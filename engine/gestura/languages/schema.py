"""Language pack schema.

Spoken and sign languages have separate pack types because they are separate languages with
separate resources. The validators turn the project's honesty rules into hard errors: a pack
cannot claim more support than its recorded evidence allows.
"""

from __future__ import annotations

import re
from datetime import date
from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import Field, StringConstraints, model_validator

from ..contracts import Capability, Model, SupportStatus

SCHEMA_VERSION = 1

PackId = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}(-[a-z0-9]{2,8})*$")]
Iso6393 = Annotated[str, StringConstraints(pattern=r"^[a-z]{3}$")]
SemVer = Annotated[str, StringConstraints(pattern=r"^\d+\.\d+\.\d+$")]
_SEGMENT = r"[A-Za-z0-9_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*"  # cannot match "." or ".."
RelPath = Annotated[str, StringConstraints(pattern=rf"^{_SEGMENT}(/{_SEGMENT})*$")]

MIN_NATIVE_SIGNERS = 3
"""Fewest native-signer assessors that can support a production claim. A floor, not a target."""


class Metric(StrEnum):
    WER = "wer"
    CER = "cer"
    MOS = "mos"
    BLEU = "bleu"
    HUMAN_ADEQUACY = "human_adequacy"
    HUMAN_COMPREHENSION = "human_comprehension"
    ISOLATED_SIGN_ACCURACY = "isolated_sign_accuracy"


HUMAN_METRICS = frozenset({Metric.HUMAN_ADEQUACY, Metric.HUMAN_COMPREHENSION})

SPOKEN_CAPABILITIES = frozenset({Capability.SPEECH_RECOGNITION, Capability.SPEECH_SYNTHESIS})
SIGN_CAPABILITIES = frozenset(
    {
        Capability.SIGN_RECOGNITION,
        Capability.SIGN_TO_TEXT,
        Capability.TEXT_TO_SIGN,
        Capability.SIGN_GENERATION,
    }
)


class Variant(Model):
    id: Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})+$")]
    name: str
    notes: str | None = None


class DatasetReference(Model):
    """A dataset that could train or evaluate this language. Listing one grants no rights."""

    name: str
    url: str | None = None
    content: str
    licence: str = Field(description="Licence as reported by the named source.")
    licence_confirmed: bool = Field(
        description="True only after someone read the licence text at its official source."
    )
    commercial_use: Literal["allowed", "not_allowed", "unknown"]
    notes: str | None = None


class DictionaryResource(Model):
    path: RelPath
    entries: int = Field(ge=1)
    licence: str


class HumanEvaluation(Model):
    native_signers: int = Field(ge=0)
    method: str
    report_url: str | None = None


class Evaluation(Model):
    capability: Capability
    metric: Metric
    value: float
    unit: str
    dataset: str
    samples: int = Field(ge=1)
    model: str
    date: date
    conditions: str = Field(description="What the number covers, and what it does not.")
    human: HumanEvaluation | None = None


class CapabilityConfig(Model):
    status: SupportStatus
    provider: str | None = Field(default=None, description="Registered provider id.")
    models: list[str] = Field(default_factory=list, description="Model ids, best first.")
    options: dict[str, str | int | float | bool] = Field(default_factory=dict)
    notes: str

    @model_validator(mode="after")
    def _claims_need_a_provider(self) -> Self:
        runnable = self.status in (SupportStatus.PRODUCTION_READY, SupportStatus.EXPERIMENTAL)
        if runnable and self.provider is None:
            raise ValueError(f"status '{self.status}' needs a provider")
        if self.status is SupportStatus.UNAVAILABLE and self.provider is not None:
            raise ValueError("status 'unavailable' must not name a provider")
        return self


class _PackBase(Model):
    schema_uri: str | None = Field(default=None, alias="$schema")
    schema_version: Literal[1]
    id: PackId
    iso_639_3: Iso6393
    name: str
    endonym: str
    pack_version: SemVer
    priority: int = Field(
        default=100, ge=1, description="Place in menus. Below 100: one of the main languages."
    )
    variants: list[Variant] = Field(default_factory=list)
    dictionary: DictionaryResource | None = None
    datasets: list[DatasetReference] = Field(default_factory=list)
    evaluations: list[Evaluation] = Field(default_factory=list)

    def _check(
        self, capabilities: dict[Capability, CapabilityConfig], allowed: frozenset[Capability]
    ) -> None:
        if set(capabilities) != allowed:
            expected = ", ".join(sorted(allowed))
            raise ValueError(f"capabilities must be exactly: {expected}")
        if len({v.id for v in self.variants}) != len(self.variants):
            raise ValueError("variant ids must be unique")
        for evaluation in self.evaluations:
            if evaluation.capability not in allowed:
                raise ValueError(f"evaluation for foreign capability '{evaluation.capability}'")
        for capability, config in capabilities.items():
            if config.status is SupportStatus.PRODUCTION_READY:
                self._require_evidence(capability)

    def _require_evidence(self, capability: Capability) -> None:
        evidence = [e for e in self.evaluations if e.capability is capability]
        if capability in SIGN_CAPABILITIES:
            # Automatic scores and isolated-sign accuracy never justify a sign-language claim.
            evidence = [
                e
                for e in evidence
                if e.metric in HUMAN_METRICS
                and e.human is not None
                and e.human.native_signers >= MIN_NATIVE_SIGNERS
            ]
            if not evidence:
                raise ValueError(
                    f"'{capability}' cannot be production_ready without a human evaluation by at "
                    f"least {MIN_NATIVE_SIGNERS} native signers"
                )
        elif not evidence:
            raise ValueError(f"'{capability}' cannot be production_ready without an evaluation")


class SpokenPrompts(Model):
    """Fixed sentences the app shows or speaks. Written by people, never machine translated."""

    please_repeat: str
    did_you_mean: str


class SpokenLanguagePack(_PackBase):
    kind: Literal["spoken"]
    locale: str = Field(description="BCP 47 tag used for text rendering.")
    direction: Literal["ltr", "rtl"] = "ltr"
    capabilities: dict[Capability, CapabilityConfig]
    prompts: SpokenPrompts

    @model_validator(mode="after")
    def _validate_pack(self) -> Self:
        self._check(self.capabilities, SPOKEN_CAPABILITIES)
        return self


class SignLanguagePack(_PackBase):
    kind: Literal["sign"]
    abbreviation: str
    region: str
    written_languages: list[PackId] = Field(
        min_length=1, description="Written languages commonly used by this signing community."
    )
    linguistic_notes: str = Field(
        description="Facts any provider must respect. Not a grammar implementation."
    )
    capabilities: dict[Capability, CapabilityConfig]
    phrase_library: RelPath | None = None
    recording_lists: list[RelPath] = Field(
        default_factory=list, description="Messages to film with signers for a future model."
    )
    automatic_identification: bool = Field(
        default=False,
        description="Only true when a dedicated, validated identification model exists.",
    )

    @model_validator(mode="after")
    def _validate_pack(self) -> Self:
        self._check(self.capabilities, SIGN_CAPABILITIES)
        if self.automatic_identification:
            recognition = self.capabilities[Capability.SIGN_RECOGNITION]
            if recognition.status is not SupportStatus.PRODUCTION_READY:
                raise ValueError("automatic_identification needs a validated recognition model")
        return self


LanguagePack = SpokenLanguagePack | SignLanguagePack


# --- Phrase libraries -------------------------------------------------------------------------


class ReviewStatus(StrEnum):
    DRAFT = "draft"
    APPROVED = "approved"
    REJECTED = "rejected"


class Signer(Model):
    credit: str = Field(min_length=1, description="How the signer wants to be credited.")
    consent_confirmed: bool
    consent_reference: str | None = Field(
        default=None, description="Where the signed consent is kept, never the document itself."
    )


class Review(Model):
    status: ReviewStatus
    reviewer: str | None = None
    reviewer_is_native_signer: bool = False
    reviewed_on: date | None = None

    @model_validator(mode="after")
    def _approval_needs_a_native_signer(self) -> Self:
        if self.status is ReviewStatus.APPROVED and not (
            self.reviewer and self.reviewer_is_native_signer and self.reviewed_on
        ):
            raise ValueError("approval needs a named native-signer reviewer and a review date")
        return self


VIDEO_SUFFIXES = (".mp4", ".webm")


class Phrase(Model):
    """One complete message, recorded by a person. Phrases are never cut up or joined."""

    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
    meanings: dict[PackId, list[Annotated[str, StringConstraints(min_length=1, max_length=300)]]]
    video: RelPath
    variant: str | None = None
    context: str | None = Field(default=None, description="When this phrasing is appropriate.")
    signer: Signer
    review: Review
    licence: str = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_phrase(self) -> Self:
        if not any(self.meanings.values()):
            raise ValueError("a phrase needs at least one written meaning")
        if not re.search(r"\.(mp4|webm)$", self.video):
            raise ValueError("video must be .mp4 or .webm")
        if self.review.status is ReviewStatus.APPROVED and not self.signer.consent_confirmed:
            raise ValueError("approval needs the signer's consent")
        return self


class PhraseLibraryFile(Model):
    schema_uri: str | None = Field(default=None, alias="$schema")
    schema_version: Literal[1]
    sign_language: PackId
    phrases: list[Phrase] = Field(default_factory=list)

    @model_validator(mode="after")
    def _unique_ids(self) -> Self:
        if len({p.id for p in self.phrases}) != len(self.phrases):
            raise ValueError("phrase ids must be unique")
        return self


# --- Recording lists --------------------------------------------------------------------------


class RecordingKind(StrEnum):
    PHRASE = "phrase"
    OTHER_SIGNING = "other_signing"
    """Signing outside the list. Without it a model learns to force everything into the list."""
    NO_SIGNING = "no_signing"


Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
Texts = dict[PackId, Annotated[str, StringConstraints(min_length=1, max_length=500)]]
"""The same text in several written languages."""


class RecordingItem(Model):
    id: Slug
    kind: RecordingKind
    group: Slug
    texts: Texts = Field(description="The meaning to sign, not words to copy.")
    hint: Texts | None = None
    takes: int | None = Field(default=None, ge=1, le=50)


class RecordingList(Model):
    """Messages of one situation that signers record in their own natural way."""

    schema_uri: str | None = Field(default=None, alias="$schema")
    schema_version: Literal[1]
    id: Slug
    sign_language: PackId
    written_language: PackId = Field(description="Every text exists at least in this language.")
    title: Texts
    situation: Texts
    review: Review
    takes_per_person: int = Field(ge=1, le=50)
    groups: dict[Slug, Texts]
    items: list[RecordingItem] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_list(self) -> Self:
        if len({i.id for i in self.items}) != len(self.items):
            raise ValueError("item ids must be unique")
        if unknown := {i.group for i in self.items} - set(self.groups):
            raise ValueError(f"unknown groups: {', '.join(sorted(unknown))}")
        texts = [self.title, self.situation, *self.groups.values(), *(i.texts for i in self.items)]
        if any(self.written_language not in t for t in texts):
            raise ValueError(f"every text needs a version in '{self.written_language}'")
        return self
