"""Builds and connects every engine service."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

from . import providers
from .config import EngineConfig
from .languages.registry import LanguageRegistry
from .languages.support import SupportService
from .metrics import Metrics
from .models.manager import ModelManager
from .pipeline.router import TranslationRouter
from .pipeline.sign_to_text import SignToTextPipeline
from .pipeline.text_to_sign import TextToSignPipeline
from .sign_generation.phrase_video import PhraseVideoGenerator
from .sign_recognition.base import RecognizerFactory
from .sign_to_text.base import TranslatorFactory
from .speech_recognition.service import SpeechRecognitionService
from .speech_synthesis.service import SpeechSynthesisService
from .text_to_sign.phrase_library import PhraseLibrary
from .training.jobs import TrainingService
from .training.store import PhraseModelStore


@dataclass(frozen=True, slots=True)
class Services:
    config: EngineConfig
    registry: LanguageRegistry
    models: ModelManager
    phrases: PhraseLibrary
    support: SupportService
    router: TranslationRouter
    recognition: SpeechRecognitionService
    synthesis: SpeechSynthesisService
    text_to_sign: TextToSignPipeline
    sign_to_text: SignToTextPipeline
    phrase_models: PhraseModelStore
    training: TrainingService
    metrics: Metrics

    def remove_model(self, model_id: str) -> None:
        self.recognition.forget(model_id)
        self.synthesis.forget(model_id)
        self.models.remove(model_id)


def build_services(
    config: EngineConfig,
    *,
    models: ModelManager | None = None,
    recognizers: Mapping[str, RecognizerFactory] = providers.SIGN_RECOGNIZERS,
    translators: Mapping[str, TranslatorFactory] = providers.SIGN_TO_TEXT_TRANSLATORS,
) -> Services:
    registry = LanguageRegistry(config.packs_dir, config.user_packs_dir)
    manager = models or ModelManager(config.models_dir)
    phrases = PhraseLibrary(registry, config.user_phrases_dir)
    phrase_models = PhraseModelStore(config.phrase_models_dir)
    sign_to_text = SignToTextPipeline(registry, recognizers, translators, phrase_models)
    support = SupportService(registry, manager, phrases, sign_to_text.provider_ids, phrase_models)
    recognition = SpeechRecognitionService(config, registry, manager)
    return Services(
        config=config,
        registry=registry,
        models=manager,
        phrases=phrases,
        support=support,
        router=TranslationRouter(registry, support, recognition),
        recognition=recognition,
        synthesis=SpeechSynthesisService(config, registry, manager),
        text_to_sign=TextToSignPipeline(phrases, PhraseVideoGenerator(phrases)),
        sign_to_text=sign_to_text,
        phrase_models=phrase_models,
        training=TrainingService(phrase_models),
        metrics=Metrics(),
    )
