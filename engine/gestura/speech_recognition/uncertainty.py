"""Decides when a transcript must be confirmed by a person.

Whisper-type models can write fluent sentences for noise or silence, so a plausible-looking
text proves nothing. Voice-activity detection removes most of that; these checks catch the rest.
"""

from __future__ import annotations

import re
import zlib

from ..contracts import Reason
from .base import RawTranscript, Transcript

# On 700 FLEURS clips, clean and noisy: asks about 92% of badly wrong sentences and 1% of good ones.
# How it was chosen, and its limits: docs/EVALUATION.md
CONFIDENCE_THRESHOLD = 0.92
"""See docs/EVALUATION.md for how this value was chosen."""
MIN_AUDIO_SECONDS = 0.35
MAX_CHARS_PER_SECOND = 30.0
MAX_COMPRESSION_RATIO = 2.4

_NON_SPEECH = re.compile(r"[\[(*♪][^\])*♪]*[\])*♪]")


def clean_text(text: str) -> str:
    """Drops non-speech annotations such as "[Music]" and tidies whitespace."""
    return re.sub(r"\s+", " ", _NON_SPEECH.sub(" ", text)).strip()


def _compression_ratio(text: str) -> float:
    data = text.encode("utf-8")
    return len(data) / len(zlib.compress(data))


def assess(raw: RawTranscript, *, audio_seconds: float, language: str | None) -> Transcript:
    text = clean_text(raw.text)
    reasons: list[Reason] = []
    if text:
        if raw.confidence is not None and raw.confidence < CONFIDENCE_THRESHOLD:
            reasons.append(Reason.LOW_CONFIDENCE)
        if audio_seconds < MIN_AUDIO_SECONDS:
            reasons.append(Reason.TOO_SHORT)
        if len(text) / max(audio_seconds, 0.1) > MAX_CHARS_PER_SECOND:
            reasons.append(Reason.IMPLAUSIBLE_RATE)
        if len(text) > 40 and _compression_ratio(text) > MAX_COMPRESSION_RATIO:
            reasons.append(Reason.REPETITIVE_OUTPUT)
    return Transcript(
        text=text,
        language=language,
        confidence=raw.confidence,
        model_id=raw.model_id,
        uncertain_reasons=tuple(reasons),
    )
