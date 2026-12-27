"""Speech recognition interface. Implement `SpeechRecognizer` to add another engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

import numpy as np
from numpy.typing import NDArray

from ..contracts import Reason

SAMPLE_RATE = 16_000
Audio = NDArray[np.float32]


@dataclass(frozen=True, slots=True)
class RawTranscript:
    """What a recogniser produced, before any uncertainty checks."""

    text: str
    confidence: float | None
    """Mean token probability from 0 to 1, or None when the model does not report one."""
    model_id: str


@dataclass(frozen=True, slots=True)
class Transcript:
    text: str
    language: str | None
    confidence: float | None
    model_id: str
    uncertain_reasons: tuple[Reason, ...] = field(default=())

    @property
    def uncertain(self) -> bool:
        return bool(self.uncertain_reasons)


class SpeechRecognizer(Protocol):
    @property
    def model_id(self) -> str: ...

    def transcribe(self, audio: Audio) -> RawTranscript:
        """Transcribe mono 16 kHz audio. Called from a worker thread; must be thread-safe."""
        ...


class LanguageIdentifier(Protocol):
    def identify(self, audio: Audio) -> str:
        """Return the most likely spoken language as an ISO 639-1 code."""
        ...
