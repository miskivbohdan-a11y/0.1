"""Models that people trained on this computer, one per sign language."""

from __future__ import annotations

import json
import logging
import shutil
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
from pydantic import Field, StringConstraints, ValidationError

from ..contracts import EngineError, Model
from ..languages.schema import PackId
from ..sign_recognition.landmarks import LandmarkSequence
from .features import FEATURE_VERSION, FEATURES, to_clips
from .trainer import REJECT, Report, Trained, members_from, weights_of

log = logging.getLogger(__name__)

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
LabelId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]


class Message(Model):
    """One message the model can recognise, with the text people see for it."""

    id: LabelId
    texts: dict[PackId, Text] = Field(min_length=1)


class SourceCredit(Model):
    """Where training clips came from. Stays with the model, because licences ask for credit."""

    title: Text
    creator: Text
    url: str | None = Field(default=None, max_length=2000)
    basis: Literal["own", "permission", "public_domain", "cc-by", "cc-by-sa", "cc-by-nc"]


class ModelCard(Model):
    schema_version: Literal[1] = 1
    feature_version: int
    sign_language: PackId
    created_at: datetime
    messages: list[Message]
    sources: list[SourceCredit]
    commercial_use: bool
    """False as soon as one source forbids it."""
    report: Report
    enabled: bool = False


class PhraseModel:
    def __init__(self, card: ModelCard, trained: Trained) -> None:
        self.card = card
        self._trained = trained
        tested = {r.id for r in card.report.labels if r.tested > 0}
        self._messages = {m.id: m for m in card.messages if m.id in tested}

    def recognise(self, sequence: LandmarkSequence) -> tuple[Message | None, float]:
        """The best message and its confidence. None: outside the list, or never tested."""
        scores = self._trained.predict(to_clips(sequence))[0]
        best = int(scores.argmax())
        label = self._trained.labels[best]
        message = None if label == REJECT else self._messages.get(label)
        return message, float(scores[best])


class PhraseModelStore:
    def __init__(self, folder: Path) -> None:
        self._folder = folder
        self._loaded: dict[str, PhraseModel] = {}

    def _path(self, language: str) -> Path:
        return self._folder / language

    def card(self, language: str) -> ModelCard | None:
        path = self._path(language) / "model.json"
        if not path.is_file():
            return None
        try:
            card = ModelCard.model_validate_json(path.read_text("utf-8"))
        except (ValidationError, OSError):
            log.exception("the trained model for %s cannot be read", language)
            return None
        return card if card.feature_version == FEATURE_VERSION else None

    def active(self, language: str) -> PhraseModel | None:
        """The model in use, or None when there is none or it is switched off."""
        if language not in self._loaded:
            card = self.card(language)
            if card is None or not card.enabled or not card.report.usable:
                return None
            with np.load(self._path(language) / "model.npz", allow_pickle=False) as file:
                stored = {name: file[name] for name in file.files}
            labels = [str(label) for label in json.loads(str(stored.pop("labels")))]
            members = members_from(stored)
            if any(m.mean.shape != (FEATURES,) for m in members):
                raise ValueError("the trained model does not fit this version")
            self._loaded[language] = PhraseModel(card, Trained(labels, members, card.report))
        return self._loaded[language]

    def save(
        self,
        language: str,
        trained: Trained,
        messages: list[Message],
        sources: list[SourceCredit],
    ) -> ModelCard:
        known = set(trained.labels)
        card = ModelCard(
            feature_version=FEATURE_VERSION,
            sign_language=language,
            created_at=datetime.now(UTC),
            messages=[m for m in messages if m.id in known],
            sources=sources,
            commercial_use=all(s.basis != "cc-by-nc" for s in sources),
            report=trained.report,
        )
        staging = self._folder / f".{language}.staging"
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir(parents=True)
        labels = np.array(json.dumps(trained.labels))
        np.savez_compressed(
            staging / "model.npz", allow_pickle=False, labels=labels, **weights_of(trained.members)
        )
        (staging / "model.json").write_text(card.model_dump_json(indent=2), "utf-8")
        shutil.rmtree(self._path(language), ignore_errors=True)
        staging.rename(self._path(language))
        self._loaded.pop(language, None)
        return card

    def enable(self, language: str, enabled: bool) -> ModelCard:
        card = self.card(language)
        if card is None:
            raise EngineError("no_model", "There is no trained model for this language.", 404)
        if enabled and not card.report.usable:
            raise EngineError("not_reliable", "The test result does not allow using it.", 409)
        card = card.model_copy(update={"enabled": enabled})
        path = self._path(language) / "model.json"
        partial = path.with_suffix(".partial")
        partial.write_text(card.model_dump_json(indent=2), "utf-8")
        partial.replace(path)
        self._loaded.pop(language, None)
        return card

    def remove(self, language: str) -> None:
        shutil.rmtree(self._path(language), ignore_errors=True)
        self._loaded.pop(language, None)
