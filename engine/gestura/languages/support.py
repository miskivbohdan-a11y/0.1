"""Works out what is really usable now: declared maturity combined with what is installed."""

from __future__ import annotations

from typing import Any

from ..contracts import Capability, Model, Readiness, SupportStatus
from ..models.manager import ModelManager
from ..text_to_sign.phrase_library import PhraseLibrary
from ..training.store import ModelCard, PhraseModelStore
from .registry import LanguageRegistry, LoadedPack
from .schema import (
    CapabilityConfig,
    DatasetReference,
    Evaluation,
    SignLanguagePack,
    SpokenLanguagePack,
    SpokenPrompts,
    Variant,
)


class CapabilityView(Model):
    capability: Capability
    status: SupportStatus
    readiness: Readiness
    provider: str | None
    models: list[str]
    installed_models: list[str]
    notes: str


class LanguageSummary(Model):
    id: str
    name: str
    endonym: str
    iso_639_3: str
    pack_version: str
    priority: int
    user_installed: bool
    variants: list[Variant]
    datasets: list[DatasetReference]
    evaluations: list[Evaluation]
    capabilities: dict[Capability, CapabilityView]


class SpokenLanguageView(LanguageSummary):
    locale: str
    direction: str
    prompts: SpokenPrompts


class SignLanguageView(LanguageSummary):
    abbreviation: str
    region: str
    written_languages: list[str]
    linguistic_notes: str
    automatic_identification: bool
    playable_phrases: int


def describe_card(card: ModelCard) -> str:
    report = card.report
    known = sum(1 for label in report.labels if label.tested > 0)
    return (
        f"A model trained on this computer. It knows {known} fixed messages and nothing else. "
        f"In a test with {report.tested} clips of people it had not seen, "
        f"{round((report.precision or 0) * 100)}% of its "
        f"answers were right, and it answered {round((report.answered or 0) * 100)}% of the time."
    )


class SupportService:
    def __init__(
        self,
        registry: LanguageRegistry,
        models: ModelManager,
        phrases: PhraseLibrary,
        sign_providers: frozenset[str],
        phrase_models: PhraseModelStore,
    ) -> None:
        self._registry = registry
        self._models = models
        self._phrases = phrases
        self._sign_providers = sign_providers
        self._phrase_models = phrase_models

    def spoken_capability(self, language: str, capability: Capability) -> CapabilityView:
        config = self._registry.spoken(language).capabilities[capability]
        installed = [m for m in config.models if self._models.is_installed(m)]
        if config.provider is None or not any(self._models.known(m) for m in config.models):
            readiness = Readiness.NO_PROVIDER
        else:
            readiness = Readiness.READY if installed else Readiness.NEEDS_MODEL
        return self._view(capability, config, config.status, readiness, installed)

    def sign_capability(self, language: str, capability: Capability) -> CapabilityView:
        config = self._registry.sign(language).capabilities[capability]
        status = config.status
        if capability in (Capability.SIGN_RECOGNITION, Capability.SIGN_TO_TEXT):
            card = self._phrase_models.card(language)
            if card is not None and card.enabled:
                config = CapabilityConfig(
                    status=SupportStatus.EXPERIMENTAL,
                    provider="phrase-model",
                    notes=describe_card(card),
                )
                return self._view(capability, config, config.status, Readiness.READY, [])
        if capability in (Capability.TEXT_TO_SIGN, Capability.SIGN_GENERATION):
            has_recordings = self._phrases.playable_count(language) > 0
            readiness = Readiness.READY if has_recordings else Readiness.NEEDS_RECORDINGS
            if has_recordings and status is SupportStatus.PLANNED:
                # Approved recordings make fixed phrases work. That is still not translation.
                status = SupportStatus.EXPERIMENTAL
        elif config.provider in self._sign_providers:
            readiness = Readiness.READY
        else:
            readiness = Readiness.NO_PROVIDER
        return self._view(capability, config, status, readiness, [])

    def _view(
        self,
        capability: Capability,
        config: CapabilityConfig,
        status: SupportStatus,
        readiness: Readiness,
        installed: list[str],
    ) -> CapabilityView:
        return CapabilityView(
            capability=capability,
            status=status,
            readiness=readiness,
            provider=config.provider,
            models=[m for m in config.models if self._models.known(m)],
            installed_models=installed,
            notes=config.notes,
        )

    def spoken_view(self, loaded: LoadedPack[SpokenLanguagePack]) -> SpokenLanguageView:
        pack = loaded.pack
        return SpokenLanguageView(
            **self._summary(loaded),
            capabilities={c: self.spoken_capability(pack.id, c) for c in pack.capabilities},
            locale=pack.locale,
            direction=pack.direction,
            prompts=pack.prompts,
        )

    def sign_view(self, loaded: LoadedPack[SignLanguagePack]) -> SignLanguageView:
        pack = loaded.pack
        return SignLanguageView(
            **self._summary(loaded),
            capabilities={c: self.sign_capability(pack.id, c) for c in pack.capabilities},
            abbreviation=pack.abbreviation,
            region=pack.region,
            written_languages=pack.written_languages,
            linguistic_notes=pack.linguistic_notes,
            automatic_identification=pack.automatic_identification,
            playable_phrases=self._phrases.playable_count(pack.id),
        )

    @staticmethod
    def _summary[P: (SpokenLanguagePack, SignLanguagePack)](
        loaded: LoadedPack[P],
    ) -> dict[str, Any]:
        pack = loaded.pack
        return {
            "id": pack.id,
            "name": pack.name,
            "endonym": pack.endonym,
            "iso_639_3": pack.iso_639_3,
            "pack_version": pack.pack_version,
            "priority": pack.priority,
            "user_installed": loaded.user_installed,
            "variants": pack.variants,
            "datasets": pack.datasets,
            "evaluations": pack.evaluations,
        }
