"""Chooses, loads and caches voices."""

from __future__ import annotations

import threading

from ..config import EngineConfig
from ..contracts import Capability, EngineError, Reason
from ..languages.registry import LanguageRegistry
from ..models.manager import ModelManager
from .base import SpeechSynthesizer, SynthesizedSpeech
from .piper import PiperSynthesizer

PROVIDER_ID = "piper"


class SpeechSynthesisService:
    def __init__(
        self, config: EngineConfig, registry: LanguageRegistry, models: ModelManager
    ) -> None:
        self._config = config
        self._registry = registry
        self._models = models
        self._voices: dict[str, SpeechSynthesizer] = {}
        self._lock = threading.Lock()

    def select_voice(self, language: str, preferred: str | None = None) -> tuple[str, int]:
        """Returns (model id, speaker index). `preferred` is "model" or "model#speaker"."""
        capability = self._registry.spoken(language).capabilities[Capability.SPEECH_SYNTHESIS]
        installed = [m for m in capability.models if self._models.is_installed(m)]
        if not installed:
            raise EngineError(
                Reason.MODEL_NOT_INSTALLED, "No voice is installed for this language.", 409
            )
        model_id, _, speaker = (preferred or "").partition("#")
        if model_id not in installed:
            return installed[0], 0
        return model_id, self._models.entry(model_id).speakers.get(speaker, 0)

    def synthesize(
        self, text: str, language: str, *, voice: str | None = None, speed: float = 1.0
    ) -> tuple[SynthesizedSpeech, str]:
        if not text.strip():
            raise EngineError(Reason.EMPTY_INPUT, "There is no text to speak.")
        model_id, speaker = self.select_voice(language, voice)
        with self._lock:
            if model_id not in self._voices:
                self._voices[model_id] = PiperSynthesizer(
                    files=self._models.files(model_id), num_threads=self._config.num_threads
                )
            synthesizer = self._voices[model_id]
        return synthesizer.synthesize(text, speaker=speaker, speed=speed), model_id

    def forget(self, model_id: str) -> None:
        with self._lock:
            self._voices.pop(model_id, None)
