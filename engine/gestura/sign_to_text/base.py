"""Sign-to-text interface: turns recognised signing into a written sentence.

This is a translation step between two languages, not a relabelling of glosses.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

from ..sign_recognition.base import RecognitionResult


@dataclass(frozen=True, slots=True)
class SignToTextResult:
    text: str
    confidence: float


class SignToTextTranslator(Protocol):
    def translate(
        self, recognition: RecognitionResult, *, sign_language: str, written_language: str
    ) -> SignToTextResult: ...


TranslatorFactory = Callable[[dict[str, str | int | float | bool]], SignToTextTranslator]
