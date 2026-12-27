"""Written message to sign output."""

from __future__ import annotations

import time

from pydantic import Field

from ..contracts import Model, OutcomeStatus, Reason
from ..sign_generation.base import HumanRecording, SignGenerator
from ..text_to_sign.base import TextToSignTranslator


class Suggestion(Model):
    phrase_id: str
    meaning: str
    similarity: float


class TextToSignOutcome(Model):
    status: OutcomeStatus
    reason: Reason | None = None
    output: HumanRecording | None = None
    suggestions: list[Suggestion] = Field(default_factory=list)
    processing_ms: float


class TextToSignPipeline:
    def __init__(self, translator: TextToSignTranslator, generator: SignGenerator) -> None:
        self._translator = translator
        self._generator = generator

    def run(
        self,
        text: str,
        *,
        written_language: str,
        sign_language: str,
        variant: str | None,
        source_confirmed: bool,
    ) -> TextToSignOutcome:
        started = time.perf_counter()

        def outcome(
            status: OutcomeStatus,
            reason: Reason | None = None,
            output: HumanRecording | None = None,
            suggestions: list[Suggestion] | None = None,
        ) -> TextToSignOutcome:
            return TextToSignOutcome(
                status=status,
                reason=reason,
                output=output,
                suggestions=suggestions or [],
                processing_ms=round((time.perf_counter() - started) * 1000, 2),
            )

        if not source_confirmed:
            # Signing a misheard sentence would spread the error, so confirm the text first.
            return outcome(OutcomeStatus.UNCERTAIN, Reason.SOURCE_NOT_CONFIRMED)
        result = self._translator.translate(
            text, written_language=written_language, sign_language=sign_language, variant=variant
        )
        if result.status is not OutcomeStatus.OK or result.plan is None:
            suggestions = [
                Suggestion(phrase_id=s.phrase_id, meaning=s.meaning, similarity=s.similarity)
                for s in result.suggestions
            ]
            return outcome(result.status, result.reason, suggestions=suggestions)
        recording = self._generator.generate(
            result.plan, sign_language=sign_language, written_language=written_language
        )
        return outcome(OutcomeStatus.OK, output=recording)
