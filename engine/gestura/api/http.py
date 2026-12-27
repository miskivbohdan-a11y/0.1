"""HTTP routes."""

from __future__ import annotations

import base64
import io
import time
import wave
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import FileResponse
from pydantic import Field

from .. import __version__
from ..contracts import Model
from ..languages.registry import PackProblem
from ..languages.schema import Phrase, RecordingList
from ..languages.support import SignLanguageView, SpokenLanguageView
from ..metrics import EngineMetrics
from ..models.manager import ModelStatus
from ..pipeline.router import Mode, Route
from ..pipeline.text_to_sign import TextToSignOutcome
from ..services import Services
from ..text_to_sign.phrase_library import PhraseView
from .security import require_admin, require_token


def _services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


Engine = Annotated[Services, Depends(_services)]

router = APIRouter(prefix="/v1", dependencies=[Depends(require_token)])
admin = APIRouter(prefix="/v1", dependencies=[Depends(require_admin)])


class Health(Model):
    version: str


class Languages(Model):
    spoken: list[SpokenLanguageView]
    sign: list[SignLanguageView]
    problems: list[PackProblem]


class SynthesisRequest(Model):
    text: str = Field(min_length=1, max_length=2000)
    language: str
    voice: str | None = None
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


class SynthesisResponse(Model):
    audio_wav_base64: str
    duration_ms: int
    processing_ms: float
    model_id: str
    skipped_characters: str


class TextToSignRequest(Model):
    text: str = Field(max_length=2000)
    written_language: str
    sign_language: str
    variant: str | None = None
    source_confirmed: bool


class ImportPackRequest(Model):
    path: str


class AddPhraseRequest(Model):
    phrase: Phrase
    video_path: str


@router.get("/health")
def health() -> Health:
    return Health(version=__version__)


@router.get("/metrics")
def metrics(engine: Engine) -> EngineMetrics:
    return engine.metrics.snapshot()


@router.get("/languages")
def languages(engine: Engine) -> Languages:
    return Languages(
        spoken=[engine.support.spoken_view(p) for p in engine.registry.all_spoken()],
        sign=[engine.support.sign_view(p) for p in engine.registry.all_sign()],
        problems=engine.registry.problems,
    )


@router.get("/route")
def route(
    engine: Engine, mode: Mode, spoken: str, sign: Annotated[str | None, Query()] = None
) -> Route:
    return engine.router.resolve(mode, spoken, sign)


# --- Models -----------------------------------------------------------------------------------


@router.get("/models")
def list_models(engine: Engine) -> list[ModelStatus]:
    return engine.models.list()


@router.post("/models/{model_id}/install", status_code=202)
def install_model(engine: Engine, model_id: str) -> ModelStatus:
    return engine.models.install(model_id)


@router.post("/models/{model_id}/cancel", status_code=202)
def cancel_install(engine: Engine, model_id: str) -> ModelStatus:
    engine.models.cancel(model_id)
    return engine.models.status(model_id)


@router.delete("/models/{model_id}")
def remove_model(engine: Engine, model_id: str) -> ModelStatus:
    engine.remove_model(model_id)
    return engine.models.status(model_id)


# --- Speech and translation -------------------------------------------------------------------


@router.post("/speech/synthesize")
def synthesize(engine: Engine, body: SynthesisRequest) -> SynthesisResponse:
    started = time.perf_counter()
    speech, model_id = engine.synthesis.synthesize(
        body.text, body.language, voice=body.voice, speed=body.speed
    )
    elapsed = (time.perf_counter() - started) * 1000
    engine.metrics.record("speech_synthesis", elapsed)
    return SynthesisResponse(
        audio_wav_base64=base64.b64encode(to_wav(speech.samples, speech.sample_rate)).decode(),
        duration_ms=speech.duration_ms,
        processing_ms=round(elapsed, 1),
        model_id=model_id,
        skipped_characters=speech.skipped_characters,
    )


@router.post("/translate/text-to-sign")
def text_to_sign(engine: Engine, body: TextToSignRequest) -> TextToSignOutcome:
    engine.registry.spoken(body.written_language)
    outcome = engine.text_to_sign.run(
        body.text,
        written_language=body.written_language,
        sign_language=body.sign_language,
        variant=body.variant,
        source_confirmed=body.source_confirmed,
    )
    engine.metrics.record("text_to_sign", outcome.processing_ms)
    return outcome


# --- Phrase recordings ------------------------------------------------------------------------


@router.get("/sign/{language}/phrases")
def list_phrases(engine: Engine, language: str) -> list[PhraseView]:
    return engine.phrases.list(language)


@router.get("/sign/{language}/phrases/{phrase_id}/video")
def phrase_video(engine: Engine, language: str, phrase_id: str) -> FileResponse:
    _, path = engine.phrases.playable(language, phrase_id)
    media_type = "video/webm" if path.suffix.lower() == ".webm" else "video/mp4"
    return FileResponse(path, media_type=media_type)


@router.delete("/sign/{language}/phrases/{phrase_id}", status_code=204)
def remove_phrase(engine: Engine, language: str, phrase_id: str) -> Response:
    engine.phrases.remove(language, phrase_id)
    return Response(status_code=204)


@admin.post("/sign/{language}/phrases", status_code=201)
def add_phrase(engine: Engine, language: str, body: AddPhraseRequest) -> PhraseView:
    return engine.phrases.add(language, body.phrase, Path(body.video_path))


@router.get("/sign/{language}/recording-lists")
def recording_lists(engine: Engine, language: str) -> list[RecordingList]:
    return engine.registry.recording_lists(language)


# --- Language packs ---------------------------------------------------------------------------


class ImportedPack(Model):
    kind: Literal["spoken", "sign"]
    id: str
    name: str


@admin.post("/packs/import", status_code=201)
def import_pack(engine: Engine, body: ImportPackRequest) -> ImportedPack:
    pack = engine.registry.import_pack(Path(body.path))
    return ImportedPack(kind=pack.kind, id=pack.id, name=pack.name)


@router.delete("/packs/{kind}/{language}", status_code=204)
def remove_pack(engine: Engine, kind: Literal["spoken", "sign"], language: str) -> Response:
    engine.registry.remove_user_pack(kind, language)
    return Response(status_code=204)


def to_wav(samples: np.ndarray, sample_rate: int) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm)
    return buffer.getvalue()
