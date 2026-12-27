"""Sign recognition interface.

Input is a continuous sequence of whole-body landmarks: both hands, face, and upper body with
timestamps. Hand shapes alone are not enough, because grammar in sign languages is also carried
by the face, head and torso.

No provider ships with Gestura. A provider may only be registered when it wraps a trained model
whose data licence permits the use, and its pack must record how it was evaluated.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from .landmarks import LandmarkSequence


@dataclass(frozen=True, slots=True)
class RecognitionResult:
    """Model output for one signed utterance.

    `representation` is passed on untouched, so both gloss-based models and end-to-end models
    that skip glosses fit this interface.
    """

    representation: Any
    confidence: float


class SignRecognizer(Protocol):
    def recognize(
        self, sequence: LandmarkSequence, *, variant: str | None
    ) -> RecognitionResult: ...


RecognizerFactory = Callable[[dict[str, str | int | float | bool]], SignRecognizer]
"""Builds a recogniser from the `options` in a language pack."""
