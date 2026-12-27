"""The list of downloadable models. Every entry pins a URL, a size and a SHA-256 digest."""

from __future__ import annotations

import json
from enum import StrEnum
from importlib import resources
from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from ..contracts import Model


class ModelKind(StrEnum):
    SPEECH_RECOGNITION = "speech_recognition"
    SPEECH_SYNTHESIS = "speech_synthesis"


class ModelLicence(Model):
    name: str
    commercial_use: Literal["allowed", "not_allowed", "review_required"]
    notes: str | None = None


class CatalogEntry(Model):
    id: Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9._-]*$")]
    kind: ModelKind
    family: Literal["whisper", "parakeet", "piper"]
    name: str
    summary: str
    languages: list[str]
    url: Annotated[str, StringConstraints(pattern=r"^https://")]
    sha256: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    download_bytes: int = Field(gt=0)
    archive_root: str
    files: dict[str, str] = Field(description="Role to path inside the archive root.")
    reports_confidence: bool = False
    detects_language: bool = False
    speakers: dict[str, int] = Field(default_factory=dict)
    licence: ModelLicence


def load_catalog() -> dict[str, CatalogEntry]:
    raw = resources.files("gestura.models").joinpath("catalog.json").read_text("utf-8")
    entries = [CatalogEntry.model_validate(item) for item in json.loads(raw)["models"]]
    catalog = {entry.id: entry for entry in entries}
    if len(catalog) != len(entries):
        raise ValueError("duplicate model id in catalog.json")
    return catalog
