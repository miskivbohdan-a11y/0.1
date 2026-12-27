"""Chooses, loads and caches recognisers for a language."""

from __future__ import annotations

import threading

from ..config import EngineConfig
from ..contracts import Capability, EngineError, Reason
from ..languages.registry import LanguageRegistry
from ..models.manager import ModelManager
from .base import SAMPLE_RATE, Audio, LanguageIdentifier, SpeechRecognizer, Transcript
from .sherpa import SherpaRecognizer, WhisperLanguageIdentifier
from .uncertainty import assess

PROVIDER_ID = "sherpa-onnx"
AUTO = "auto"


class SpeechRecognitionService:
    def __init__(
        self, config: EngineConfig, registry: LanguageRegistry, models: ModelManager
    ) -> None:
        self._config = config
        self._registry = registry
        self._models = models
        self._recognizers: dict[tuple[str, str], SpeechRecognizer] = {}
        self._identifiers: dict[str, LanguageIdentifier] = {}
        self._lock = threading.Lock()

    def select_model(self, language: str, preferred: str | None = None) -> str:
        """The preferred model if usable, else the first installed one in the pack's order."""
        capability = self._registry.spoken(language).capabilities[Capability.SPEECH_RECOGNITION]
        candidates = [m for m in capability.models if self._models.is_installed(m)]
        if not candidates:
            raise EngineError(
                Reason.MODEL_NOT_INSTALLED,
                "No speech recognition model is installed for this language.",
                409,
            )
        return preferred if preferred in candidates else candidates[0]

    def recognizer(self, language: str, preferred: str | None = None) -> SpeechRecognizer:
        model_id = self.select_model(language, preferred)
        options = (
            self._registry.spoken(language).capabilities[Capability.SPEECH_RECOGNITION].options
        )
        entry = self._models.entry(model_id)
        # Parakeet ignores the language, so one loaded copy serves all of them.
        model_language = (
            str(options.get("model_language", language)) if entry.family == "whisper" else ""
        )
        key = (model_id, model_language)
        with self._lock:
            if key not in self._recognizers:
                # Speech models are large: keep only one in memory.
                self._recognizers.clear()
                self._recognizers[key] = SherpaRecognizer(
                    model_id=model_id,
                    family=entry.family,
                    files=self._models.files(model_id),
                    language=model_language,
                    num_threads=self._config.num_threads,
                )
            return self._recognizers[key]

    def identifier_model(self) -> str | None:
        return next(
            (
                status.entry.id
                for status in self._models.list()
                if status.entry.detects_language and self._models.is_installed(status.entry.id)
            ),
            None,
        )

    def _identifier(self) -> LanguageIdentifier:
        model_id = self.identifier_model()
        if model_id is None:
            raise EngineError(
                Reason.MODEL_NOT_INSTALLED,
                "Automatic language detection needs a Whisper model. Choose a language instead.",
                409,
            )
        with self._lock:
            if model_id not in self._identifiers:
                self._identifiers[model_id] = WhisperLanguageIdentifier(
                    files=self._models.files(model_id), num_threads=self._config.num_threads
                )
            return self._identifiers[model_id]

    def prepare(self, language: str, preferred: str | None = None) -> str | None:
        """Loads models up front so the first utterance is not delayed."""
        if language == AUTO:
            self._identifier()
            return None
        return self.recognizer(language, preferred).model_id

    def transcribe(self, audio: Audio, language: str, preferred: str | None = None) -> Transcript:
        seconds = audio.size / SAMPLE_RATE
        if language == AUTO:
            language = self._identifier().identify(audio)
            if not self._registry.has_spoken(language):
                # Never guess a neighbouring language: say so and let the user choose.
                return Transcript(
                    text="",
                    language=language,
                    confidence=None,
                    model_id=self.identifier_model() or "",
                    uncertain_reasons=(Reason.LANGUAGE_NOT_SUPPORTED,),
                )
        raw = self.recognizer(language, preferred).transcribe(audio)
        return assess(raw, audio_seconds=seconds, language=language)

    def forget(self, model_id: str) -> None:
        """Releases a model before its files are deleted."""
        with self._lock:
            self._recognizers = {k: v for k, v in self._recognizers.items() if k[0] != model_id}
            self._identifiers.pop(model_id, None)
