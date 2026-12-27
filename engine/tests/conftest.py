from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from gestura.api.app import create_app
from gestura.config import EngineConfig
from gestura.services import Services, build_services

TOKEN = "t" * 40
ADMIN = "a" * 40
AUTH = {"authorization": f"Bearer {TOKEN}"}
ADMIN_AUTH = {"authorization": f"Bearer {ADMIN}"}
PACKS = Path(__file__).resolve().parents[2] / "language-packs"


@pytest.fixture
def config(tmp_path: Path) -> EngineConfig:
    return EngineConfig(
        data_dir=tmp_path / "data", packs_dir=PACKS, token=TOKEN, admin_token=ADMIN, num_threads=2
    )


@pytest.fixture
def services(config: EngineConfig) -> Services:
    return build_services(config)


@pytest.fixture
def client(services: Services) -> TestClient:
    return TestClient(create_app(services), headers=AUTH)


@pytest.fixture(scope="session")
def models_dir() -> Path:
    """Folder with installed models. Tests that need one are skipped, not faked, without it."""
    path = os.environ.get("GESTURA_TEST_MODELS")
    if not path:
        pytest.skip("set GESTURA_TEST_MODELS to a folder of installed models")
    return Path(path)


def make_phrase(**changes: Any) -> dict[str, Any]:
    phrase: dict[str, Any] = {
        "id": "test-card",
        "meanings": {"en": ["Where is the station?"]},
        "video": "test-card.webm",
        "signer": {"credit": "Test Signer", "consent_confirmed": True},
        "review": {
            "status": "approved",
            "reviewer": "Test Reviewer",
            "reviewer_is_native_signer": True,
            "reviewed_on": "2026-01-01",
        },
        "licence": "Test only",
    }
    return phrase | changes


@pytest.fixture
def add_phrases(services: Services, tmp_path: Path) -> Any:
    from gestura.languages.schema import Phrase

    def add(*phrases: dict[str, Any], sign_language: str = "bfi") -> None:
        video = tmp_path / "clip.webm"
        video.write_bytes(b"not a real video; the engine only streams it")
        for phrase in phrases:
            services.phrases.add(sign_language, Phrase.model_validate(phrase), video)

    return add


@pytest.fixture
def pack_copy(tmp_path: Path) -> Any:
    """Copies a bundled pack and lets the test change its pack.json."""

    def copy(relative: str, **changes: Any) -> Path:
        target = tmp_path / "packs" / relative
        shutil.copytree(PACKS / relative, target)
        path = target / "pack.json"
        path.write_text(json.dumps(json.loads(path.read_text("utf-8")) | changes), "utf-8")
        return target

    return copy
