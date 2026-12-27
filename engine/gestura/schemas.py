"""Exports JSON Schemas so that editors can check language packs while they are written."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from .languages.schema import PhraseLibraryFile, RecordingList, SignLanguagePack, SpokenLanguagePack

SCHEMAS: dict[str, type[BaseModel]] = {
    "spoken-language-pack.schema.json": SpokenLanguagePack,
    "sign-language-pack.schema.json": SignLanguagePack,
    "phrase-library.schema.json": PhraseLibraryFile,
    "recording-list.schema.json": RecordingList,
}


def render(model: type[BaseModel]) -> str:
    schema: dict[str, Any] = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        **model.model_json_schema(by_alias=True),
    }
    return json.dumps(schema, indent=2, ensure_ascii=False) + "\n"


def export(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name, model in SCHEMAS.items():
        (directory / name).write_text(render(model), "utf-8")
