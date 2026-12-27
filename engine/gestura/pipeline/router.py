"""Plans the stages for a language pair and says which of them can run."""

from __future__ import annotations

from enum import StrEnum

from ..contracts import Capability, Model, Readiness, SupportStatus
from ..languages.registry import LanguageRegistry
from ..languages.support import CapabilityView, SupportService
from ..speech_recognition.service import AUTO, SpeechRecognitionService

_RANK = {
    SupportStatus.UNAVAILABLE: 0,
    SupportStatus.PLANNED: 1,
    SupportStatus.EXPERIMENTAL: 2,
    SupportStatus.PRODUCTION_READY: 3,
}


class Mode(StrEnum):
    CAPTIONS = "captions"
    SPEECH_TO_SIGN = "speech_to_sign"
    TEXT_TO_SIGN = "text_to_sign"
    SIGN_TO_TEXT = "sign_to_text"
    SIGN_TO_SPEECH = "sign_to_speech"


_STAGES: dict[Mode, tuple[Capability, ...]] = {
    Mode.CAPTIONS: (Capability.SPEECH_RECOGNITION,),
    Mode.SPEECH_TO_SIGN: (
        Capability.SPEECH_RECOGNITION,
        Capability.TEXT_TO_SIGN,
        Capability.SIGN_GENERATION,
    ),
    Mode.TEXT_TO_SIGN: (Capability.TEXT_TO_SIGN, Capability.SIGN_GENERATION),
    Mode.SIGN_TO_TEXT: (Capability.SIGN_RECOGNITION, Capability.SIGN_TO_TEXT),
    Mode.SIGN_TO_SPEECH: (
        Capability.SIGN_RECOGNITION,
        Capability.SIGN_TO_TEXT,
        Capability.SPEECH_SYNTHESIS,
    ),
}
_SPOKEN_STAGES = (Capability.SPEECH_RECOGNITION, Capability.SPEECH_SYNTHESIS)


class Route(Model):
    mode: Mode
    spoken_language: str
    sign_language: str | None
    stages: list[CapabilityView]
    status: SupportStatus
    """The weakest stage decides the status of the whole route."""
    runnable: bool
    common_pair: bool
    """False when the signing community does not usually use this written language."""


class TranslationRouter:
    def __init__(
        self,
        registry: LanguageRegistry,
        support: SupportService,
        recognition: SpeechRecognitionService,
    ) -> None:
        self._registry = registry
        self._support = support
        self._recognition = recognition

    def resolve(self, mode: Mode, spoken: str, sign: str | None) -> Route:
        stages = [self._stage(c, spoken, sign or "") for c in _STAGES[mode]]
        common = (
            True
            if mode is Mode.CAPTIONS or sign is None or spoken == AUTO
            else spoken in self._registry.sign(sign).written_languages
        )
        return Route(
            mode=mode,
            spoken_language=spoken,
            sign_language=None if mode is Mode.CAPTIONS else sign,
            stages=stages,
            status=min((s.status for s in stages), key=_RANK.__getitem__),
            runnable=all(s.readiness is Readiness.READY for s in stages),
            common_pair=common,
        )

    def _stage(self, capability: Capability, spoken: str, sign: str) -> CapabilityView:
        if capability not in _SPOKEN_STAGES:
            return self._support.sign_capability(sign, capability)
        if spoken == AUTO and capability is Capability.SPEECH_RECOGNITION:
            model = self._recognition.identifier_model()
            return CapabilityView(
                capability=capability,
                status=SupportStatus.EXPERIMENTAL,
                readiness=Readiness.READY if model else Readiness.NEEDS_MODEL,
                provider="sherpa-onnx",
                models=["whisper-base", "whisper-small"],
                installed_models=[model] if model else [],
                notes="Detects the spoken language for each sentence. Needs a Whisper model.",
            )
        return self._support.spoken_capability(spoken, capability)
