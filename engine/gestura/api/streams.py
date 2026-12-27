"""WebSocket streams for live speech and live landmarks.

Protocol: the client sends one JSON "start" message carrying the token, then binary data, and may
send {"type": "flush"} (used by Pause) or {"type": "stop"}. Audio and landmarks stay in memory
only until their utterance has been processed.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import Field, ValidationError

from ..contracts import EngineError, Model
from ..services import Services
from ..sign_recognition.activity import ActivitySegmenter, SignSegment
from ..sign_recognition.landmarks import LAYOUT_VERSION, LandmarkSequence
from ..speech_recognition.base import SAMPLE_RATE, Audio
from ..speech_recognition.segmenter import END_SILENCE_SECONDS, SpeechSegmenter
from .security import websocket_allowed

log = logging.getLogger(__name__)
router = APIRouter(prefix="/v1")

_START_TIMEOUT = 5.0
_MAX_MESSAGE = 1 << 20
_INTERIM_EVERY = 0.8
_INTERIM_MIN_SECONDS = 0.6
CLOSE_UNAUTHORIZED = 4401
CLOSE_BAD_REQUEST = 4400


class SpeechStart(Model):
    type: Literal["start"]
    token: str
    language: str
    model: str | None = None
    interim: bool = True


class SignStart(Model):
    type: Literal["start"]
    token: str
    sign_language: str
    written_language: str
    variant: str | None = None
    layout_version: int = Field(ge=1)


async def _handshake[S: (SpeechStart, SignStart)](websocket: WebSocket, model: type[S]) -> S | None:
    await websocket.accept()
    try:
        raw = await asyncio.wait_for(websocket.receive_text(), _START_TIMEOUT)
        start = model.model_validate_json(raw)
    except (TimeoutError, ValidationError, KeyError, WebSocketDisconnect):
        with contextlib.suppress(RuntimeError):
            await websocket.close(CLOSE_BAD_REQUEST)
        return None
    if not websocket_allowed(websocket, start.token):
        await websocket.close(CLOSE_UNAUTHORIZED)
        return None
    return start


async def _fail(websocket: WebSocket, code: str, message: str) -> None:
    await websocket.send_json({"type": "error", "code": code, "message": message})
    await websocket.close(CLOSE_BAD_REQUEST)


async def _receive(websocket: WebSocket) -> bytes | str | None:
    """Binary data, a control word, or None once the client has gone."""
    message = await websocket.receive()
    if message["type"] == "websocket.disconnect":
        return None
    if (data := message.get("bytes")) is not None:
        if len(data) > _MAX_MESSAGE:
            raise EngineError("message_too_large", "The message is too large.")
        return bytes(data)
    try:
        control: Any = json.loads(message.get("text") or "")
        return str(control["type"])
    except (json.JSONDecodeError, KeyError, TypeError):
        raise EngineError("bad_message", "Control messages must be JSON with a type.") from None


@dataclass(slots=True)
class _Utterance:
    id: int
    audio: Audio
    ended_at: float


class _SpeechSession:
    def __init__(self, websocket: WebSocket, services: Services, start: SpeechStart) -> None:
        self._ws = websocket
        self._services = services
        self._start = start
        self._segmenter = SpeechSegmenter()
        self._queue: asyncio.Queue[_Utterance] = asyncio.Queue()
        self._next_id = 1
        self._speaking = False
        self._interim: asyncio.Task[None] | None = None
        self._last_interim = 0.0

    async def run(self) -> None:
        worker = asyncio.create_task(self._work())
        try:
            while (message := await _receive(self._ws)) is not None:
                if isinstance(message, bytes):
                    await self._audio(message)
                elif message in ("flush", "stop"):
                    self._enqueue(self._segmenter.flush())
                    await self._update_speaking()
                    if message == "stop":
                        await self._queue.join()
                        await self._ws.send_json({"type": "stopped"})
                        await self._ws.close()
                        return
        finally:
            worker.cancel()
            if self._interim:
                self._interim.cancel()

    async def _audio(self, data: bytes) -> None:
        if len(data) % 2:
            raise EngineError("bad_audio", "Audio must be 16-bit mono PCM at 16 kHz.")
        samples = np.frombuffer(data, dtype="<i2").astype(np.float32) / np.float32(32768)
        self._enqueue(self._segmenter.feed(samples))
        await self._update_speaking()
        self._maybe_interim()

    def _enqueue(self, utterances: Any) -> None:
        for audio in utterances:
            self._queue.put_nowait(_Utterance(self._next_id, audio, time.perf_counter()))
            self._next_id += 1

    async def _update_speaking(self) -> None:
        if self._segmenter.speaking != self._speaking:
            self._speaking = self._segmenter.speaking
            await self._ws.send_json({"type": "speech", "active": self._speaking})

    def _maybe_interim(self) -> None:
        now = time.perf_counter()
        busy = self._interim is not None and not self._interim.done()
        if (
            not self._start.interim
            or busy
            or not self._queue.empty()
            or not self._segmenter.speaking
            or now - self._last_interim < _INTERIM_EVERY
        ):
            return
        audio = self._segmenter.current_audio()
        if audio.size >= _INTERIM_MIN_SECONDS * SAMPLE_RATE:
            self._last_interim = now
            self._interim = asyncio.create_task(self._send_interim(self._next_id, audio))

    async def _send_interim(self, utterance_id: int, audio: Audio) -> None:
        transcript = await self._transcribe(audio)
        # The final result may have arrived first; never overwrite it with an older guess.
        if transcript.text and utterance_id == self._next_id:
            await self._ws.send_json(
                {"type": "interim", "id": utterance_id, "text": transcript.text}
            )

    async def _transcribe(self, audio: Audio) -> Any:
        return await asyncio.to_thread(
            self._services.recognition.transcribe, audio, self._start.language, self._start.model
        )

    async def _work(self) -> None:
        while True:
            utterance = await self._queue.get()
            try:
                await self._send_final(utterance)
            except EngineError as error:
                await self._ws.send_json(
                    {"type": "utterance_failed", "id": utterance.id, "code": error.code}
                )
            except (RuntimeError, WebSocketDisconnect):
                return
            finally:
                self._queue.task_done()

    async def _send_final(self, utterance: _Utterance) -> None:
        started = time.perf_counter()
        transcript = await self._transcribe(utterance.audio)
        finished = time.perf_counter()
        # Counted from the last spoken sound, including the pause that ends an utterance.
        latency = (finished - utterance.ended_at + END_SILENCE_SECONDS) * 1000
        self._services.metrics.record("speech_recognition", (finished - started) * 1000)
        self._services.metrics.record("caption_latency", latency)
        await self._ws.send_json(
            {
                "type": "final",
                "id": utterance.id,
                "text": transcript.text,
                "language": transcript.language,
                "confidence": transcript.confidence,
                "uncertain_reasons": list(transcript.uncertain_reasons),
                "model_id": transcript.model_id,
                "audio_ms": round(utterance.audio.size / SAMPLE_RATE * 1000),
                "processing_ms": round((finished - started) * 1000, 1),
                "latency_ms": round(latency, 1),
            }
        )


@router.websocket("/speech/stream")
async def speech_stream(websocket: WebSocket) -> None:
    services: Services = websocket.app.state.services
    if (start := await _handshake(websocket, SpeechStart)) is None:
        return
    with contextlib.suppress(WebSocketDisconnect, RuntimeError):
        try:
            model = await asyncio.to_thread(
                services.recognition.prepare, start.language, start.model
            )
            await websocket.send_json({"type": "ready", "model_id": model})
            await _SpeechSession(websocket, services, start).run()
        except EngineError as error:
            await _fail(websocket, error.code, error.message)


@router.websocket("/sign/stream")
async def sign_stream(websocket: WebSocket) -> None:
    services: Services = websocket.app.state.services
    if (start := await _handshake(websocket, SignStart)) is None:
        return
    segmenter = ActivitySegmenter()
    utterance_id = 0
    signing = False

    async def finish(segment: SignSegment | None) -> None:
        nonlocal utterance_id
        if segment is None:
            return
        utterance_id += 1
        outcome = await asyncio.to_thread(
            services.sign_to_text.run,
            segment,
            sign_language=start.sign_language,
            written_language=start.written_language,
            variant=start.variant,
        )
        services.metrics.record("sign_to_text", outcome.processing_ms)
        await websocket.send_json(
            {"type": "utterance", "id": utterance_id, "outcome": outcome.model_dump(mode="json")}
        )

    with contextlib.suppress(WebSocketDisconnect, RuntimeError):
        try:
            if start.layout_version != LAYOUT_VERSION:
                raise EngineError("layout_version", f"Expected landmark layout {LAYOUT_VERSION}.")
            services.registry.sign(start.sign_language)
            services.registry.spoken(start.written_language)
            await websocket.send_json({"type": "ready"})
            while (message := await _receive(websocket)) is not None:
                if isinstance(message, bytes):
                    try:
                        frames = LandmarkSequence.from_bytes(message)
                    except ValueError as error:
                        raise EngineError("bad_landmarks", str(error)) from error
                    for frame in frames.data:
                        await finish(segmenter.push(frame.copy()))
                elif message in ("flush", "stop"):
                    await finish(segmenter.flush())
                if segmenter.signing != signing:
                    signing = segmenter.signing
                    await websocket.send_json({"type": "signing", "active": signing})
                if message == "stop":
                    await websocket.send_json({"type": "stopped"})
                    await websocket.close()
                    return
        except EngineError as error:
            await _fail(websocket, error.code, error.message)
