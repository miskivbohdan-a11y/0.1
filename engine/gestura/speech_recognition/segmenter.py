"""Splits a live audio stream into utterances with Silero voice-activity detection."""

from __future__ import annotations

from collections.abc import Iterator
from importlib import resources

import numpy as np
import sherpa_onnx

from .base import SAMPLE_RATE, Audio

END_SILENCE_SECONDS = 0.5
MAX_UTTERANCE_SECONDS = 20.0  # Whisper accepts at most 30 s
_WINDOW = 512


class SpeechSegmenter:
    """Feed audio in any chunk size; completed utterances come out."""

    def __init__(self) -> None:
        model = resources.files("gestura.resources").joinpath("silero_vad.onnx")
        config = sherpa_onnx.VadModelConfig(
            silero_vad=sherpa_onnx.SileroVadModelConfig(
                model=str(model),
                threshold=0.5,
                min_silence_duration=END_SILENCE_SECONDS,
                min_speech_duration=0.2,
                max_speech_duration=MAX_UTTERANCE_SECONDS,
                window_size=_WINDOW,
            ),
            sample_rate=SAMPLE_RATE,
            num_threads=1,
        )
        self._vad = sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=60)
        self._pending: Audio = np.empty(0, dtype=np.float32)
        self._current: list[Audio] = []

    @property
    def speaking(self) -> bool:
        return bool(self._current)

    def current_audio(self) -> Audio:
        """The utterance still being spoken, for interim captions."""
        return np.concatenate(self._current) if self._current else np.empty(0, dtype=np.float32)

    def feed(self, audio: Audio) -> Iterator[Audio]:
        self._pending = np.concatenate([self._pending, audio])
        while self._pending.size >= _WINDOW:
            window, self._pending = self._pending[:_WINDOW], self._pending[_WINDOW:]
            self._vad.accept_waveform(window)
            if self._vad.is_speech_detected():
                self._current.append(window)
            else:
                self._current.clear()
            yield from self._drain()

    def flush(self) -> Iterator[Audio]:
        self._vad.flush()
        self._current.clear()
        self._pending = np.empty(0, dtype=np.float32)
        yield from self._drain()

    def _drain(self) -> Iterator[Audio]:
        while not self._vad.empty():
            yield np.asarray(self._vad.front.samples, dtype=np.float32)
            self._vad.pop()
