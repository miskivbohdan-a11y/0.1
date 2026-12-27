"""One signed utterance to written text, or an honest reason why not."""

from __future__ import annotations

import logging
import time
from collections.abc import Mapping

from ..contracts import Capability, Model, OutcomeStatus, Reason
from ..languages.registry import LanguageRegistry
from ..sign_recognition.activity import MovementCues, SignSegment, TrackingQuality
from ..sign_recognition.base import RecognizerFactory, SignRecognizer
from ..sign_to_text.base import SignToTextTranslator, TranslatorFactory
from ..training.store import PhraseModelStore

log = logging.getLogger(__name__)
DEFAULT_MIN_CONFIDENCE = 0.8


class SignToTextOutcome(Model):
    status: OutcomeStatus
    reason: Reason | None = None
    text: str | None = None
    confidence: float | None = None
    duration_ms: float
    processing_ms: float
    cues: MovementCues
    quality: TrackingQuality


class SignToTextPipeline:
    """Uses the model trained on this computer if one is switched on.

    Otherwise recognisers and translators are looked up by the provider ids in each sign pack.
    """

    def __init__(
        self,
        registry: LanguageRegistry,
        recognizers: Mapping[str, RecognizerFactory],
        translators: Mapping[str, TranslatorFactory],
        phrase_models: PhraseModelStore,
    ) -> None:
        self._registry = registry
        self._recognizers = recognizers
        self._translators = translators
        self._phrase_models = phrase_models
        self._loaded: dict[str, tuple[SignRecognizer, SignToTextTranslator, float]] = {}

    @property
    def provider_ids(self) -> frozenset[str]:
        return frozenset(self._recognizers) | frozenset(self._translators)

    def _providers(
        self, sign_language: str
    ) -> tuple[SignRecognizer, SignToTextTranslator, float] | None:
        if sign_language not in self._loaded:
            capabilities = self._registry.sign(sign_language).capabilities
            recognition = capabilities[Capability.SIGN_RECOGNITION]
            translation = capabilities[Capability.SIGN_TO_TEXT]
            make_recognizer = self._recognizers.get(recognition.provider or "")
            make_translator = self._translators.get(translation.provider or "")
            if make_recognizer is None or make_translator is None:
                return None
            self._loaded[sign_language] = (
                make_recognizer(recognition.options),
                make_translator(translation.options),
                float(translation.options.get("min_confidence", DEFAULT_MIN_CONFIDENCE)),
            )
        return self._loaded[sign_language]

    def run(
        self,
        segment: SignSegment,
        *,
        sign_language: str,
        written_language: str,
        variant: str | None,
    ) -> SignToTextOutcome:
        started = time.perf_counter()

        def outcome(
            status: OutcomeStatus,
            reason: Reason | None = None,
            text: str | None = None,
            confidence: float | None = None,
        ) -> SignToTextOutcome:
            return SignToTextOutcome(
                status=status,
                reason=reason,
                text=text,
                confidence=confidence,
                duration_ms=round(segment.sequence.duration_ms, 1),
                processing_ms=round((time.perf_counter() - started) * 1000, 2),
                cues=segment.cues,
                quality=segment.quality,
            )

        try:
            phrases = self._phrase_models.active(sign_language)
            providers = None if phrases else self._providers(sign_language)
            if phrases is None and providers is None:
                return outcome(OutcomeStatus.UNAVAILABLE, Reason.NO_PROVIDER)
            if not segment.quality.sufficient:
                return outcome(OutcomeStatus.UNCERTAIN, Reason.POOR_TRACKING)
            if phrases is not None:
                message, sure = phrases.recognise(segment.sequence)
                if message is None:
                    return outcome(OutcomeStatus.UNCERTAIN, Reason.NOT_IN_LIST)
                # A guess below the limit is not shown at all: it would look like a translation.
                if sure < (phrases.card.report.threshold or 1):
                    return outcome(OutcomeStatus.UNCERTAIN, Reason.NOT_IN_LIST)
                text = message.texts.get(written_language)
                if text is None:
                    return outcome(OutcomeStatus.UNAVAILABLE, Reason.NO_TEXT_IN_LANGUAGE)
                return outcome(OutcomeStatus.OK, None, text, sure)
            assert providers is not None
            recognizer, translator, minimum = providers
            recognition = recognizer.recognize(segment.sequence, variant=variant)
            result = translator.translate(
                recognition, sign_language=sign_language, written_language=written_language
            )
        except Exception:
            log.exception("sign-to-text provider failed for %s", sign_language)
            return outcome(OutcomeStatus.UNAVAILABLE, Reason.PROVIDER_FAILED)

        confidence = min(recognition.confidence, result.confidence)
        if confidence < minimum:
            return outcome(OutcomeStatus.UNCERTAIN, Reason.LOW_CONFIDENCE, result.text, confidence)
        return outcome(OutcomeStatus.OK, None, result.text, confidence)
