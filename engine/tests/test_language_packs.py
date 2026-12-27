"""The registry, and the rules that stop packs from claiming unproven support."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from gestura.contracts import Capability, EngineError, Readiness, SupportStatus
from gestura.languages.registry import LanguageRegistry
from gestura.languages.schema import Phrase, SignLanguagePack, SpokenLanguagePack
from gestura.models.catalog import load_catalog
from gestura.schemas import SCHEMAS, render
from gestura.services import Services

from .conftest import PACKS, make_phrase


@pytest.fixture
def registry(tmp_path: Path) -> LanguageRegistry:
    return LanguageRegistry(PACKS, tmp_path)


def raw(relative: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((PACKS / relative / "pack.json").read_text("utf-8"))
    return data


def test_all_bundled_packs_load(registry: LanguageRegistry) -> None:
    assert registry.problems == []
    assert {p.pack.id for p in registry.all_spoken()} == {"uk", "en", "de", "gsw", "fr", "it"}
    assert {p.pack.id for p in registry.all_sign()} == {
        "ukl", "gsg", "ils", "sgg", "ase", "bfi", "fsl", "ise",
    }  # fmt: skip


def test_spoken_and_sign_registries_are_separate(registry: LanguageRegistry) -> None:
    with pytest.raises(EngineError):
        registry.sign("uk")
    with pytest.raises(EngineError):
        registry.spoken("ukl")


def test_bundled_packs_make_no_unproven_claims(registry: LanguageRegistry) -> None:
    for loaded in registry.all_sign():
        recognition = loaded.pack.capabilities[Capability.SIGN_RECOGNITION]
        assert recognition.status is SupportStatus.UNAVAILABLE
        assert not loaded.pack.automatic_identification
    packs = [*registry.all_spoken(), *registry.all_sign()]
    statuses = {c.status for p in packs for c in p.pack.capabilities.values()}
    assert SupportStatus.PRODUCTION_READY not in statuses


def test_models_named_by_packs_exist(registry: LanguageRegistry) -> None:
    catalog = load_catalog()
    for loaded in registry.all_spoken():
        for capability in loaded.pack.capabilities.values():
            for model in capability.models:
                assert loaded.pack.id in catalog[model].languages


def test_exported_schemas_are_current() -> None:
    folder = PACKS.parent / "schemas"
    for name, model in SCHEMAS.items():
        assert (folder / name).read_text("utf-8") == render(model), "run: npm run schemas"


def _claim(pack: dict[str, Any], capability: str, evaluation: dict[str, Any] | None) -> Any:
    pack = copy.deepcopy(pack)
    pack["capabilities"][capability] |= {"status": "production_ready", "provider": "x"}
    pack["evaluations"] = [evaluation] if evaluation else []
    return pack


def _evaluation(capability: str, metric: str, signers: int | None) -> dict[str, Any]:
    return {
        "capability": capability, "metric": metric, "value": 0.99, "unit": "ratio",
        "dataset": "d", "samples": 500, "model": "m", "date": "2026-01-01", "conditions": "c",
        "human": None if signers is None else {"native_signers": signers, "method": "m"},
    }  # fmt: skip


@pytest.mark.parametrize(
    "evaluation",
    [
        None,
        _evaluation("sign_to_text", "bleu", None),
        _evaluation("sign_to_text", "isolated_sign_accuracy", 10),
        _evaluation("sign_to_text", "human_adequacy", 2),
        _evaluation("sign_recognition", "human_adequacy", 10),
    ],
    ids=["none", "automatic-score", "isolated-signs", "too-few-signers", "other-capability"],
)
def test_sign_translation_claim_needs_native_signers(evaluation: dict[str, Any] | None) -> None:
    with pytest.raises(ValidationError, match="native signers"):
        SignLanguagePack.model_validate(_claim(raw("sign/bfi"), "sign_to_text", evaluation))


def test_sign_translation_claim_with_evidence_is_accepted() -> None:
    evaluation = _evaluation("sign_to_text", "human_adequacy", 5)
    SignLanguagePack.model_validate(_claim(raw("sign/bfi"), "sign_to_text", evaluation))


def test_speech_claim_needs_an_evaluation() -> None:
    with pytest.raises(ValidationError, match="without an evaluation"):
        SpokenLanguagePack.model_validate(_claim(raw("spoken/uk"), "speech_recognition", None))


def test_identification_needs_a_validated_model() -> None:
    with pytest.raises(ValidationError, match="validated recognition model"):
        SignLanguagePack.model_validate(raw("sign/ase") | {"automatic_identification": True})


def test_experimental_status_needs_a_provider() -> None:
    pack = raw("sign/ase")
    pack["capabilities"]["sign_recognition"]["status"] = "experimental"
    with pytest.raises(ValidationError, match="needs a provider"):
        SignLanguagePack.model_validate(pack)


@pytest.mark.parametrize(
    "changes",
    [
        {"signer": {"credit": "A", "consent_confirmed": False}},
        {"review": {"status": "approved", "reviewer": "B", "reviewed_on": "2026-01-01"}},
        {"review": {"status": "approved", "reviewer_is_native_signer": True}},
        {"video": "../../secrets.mp4"},
        {"video": "/etc/passwd.mp4"},
        {"video": "script.js"},
        {"meanings": {}},
    ],
    ids=["no-consent", "not-native", "no-reviewer", "traversal", "absolute", "type", "no-meaning"],
)
def test_invalid_phrases_are_rejected(changes: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        Phrase.model_validate(make_phrase(**changes))


def test_a_broken_pack_is_reported_and_does_not_hide_others(tmp_path: Path) -> None:
    broken = tmp_path / "spoken" / "xx"
    broken.mkdir(parents=True)
    (broken / "pack.json").write_text("{", "utf-8")
    registry = LanguageRegistry(PACKS, tmp_path)
    assert len(registry.all_spoken()) == 6
    assert [p.location for p in registry.problems] == ["spoken/xx"]
    assert "not valid JSON" in registry.problems[0].message


def test_a_new_language_needs_only_a_pack(pack_copy: Any, tmp_path: Path) -> None:
    source = pack_copy("sign/bfi", id="asf", iso_639_3="asf", name="Auslan", phrase_library=None)
    registry = LanguageRegistry(PACKS, tmp_path / "user")
    registry.import_pack(source)
    assert registry.sign("asf").name == "Auslan"
    assert registry.loaded_sign("asf").user_installed
    registry.remove_user_pack("sign", "asf")
    assert not registry.has_sign("asf")


def test_import_copies_only_referenced_files(pack_copy: Any, tmp_path: Path) -> None:
    source: Path = pack_copy("sign/bfi")
    (source / "extra.sh").write_text("echo", "utf-8")
    registry = LanguageRegistry(PACKS, tmp_path / "user")
    registry.import_pack(source)
    copied = {p.name for p in (tmp_path / "user/sign/bfi").rglob("*") if p.is_file()}
    assert copied == {"pack.json", "phrases.json"}


def test_import_refuses_links_out_of_the_folder(pack_copy: Any, tmp_path: Path) -> None:
    source: Path = pack_copy("sign/bfi")
    library = source / "phrases" / "phrases.json"
    library.unlink()
    library.symlink_to(PACKS / "sign/bfi/phrases/phrases.json")
    registry = LanguageRegistry(PACKS, tmp_path / "user")
    with pytest.raises(EngineError, match="leaves the language pack"):
        registry.import_pack(source)


def test_bundled_packs_cannot_be_removed(registry: LanguageRegistry) -> None:
    with pytest.raises(EngineError, match="you added"):
        registry.remove_user_pack("sign", "bfi")


def test_recordings_turn_planned_into_experimental(services: Services, add_phrases: Any) -> None:
    before = services.support.sign_capability("bfi", Capability.TEXT_TO_SIGN)
    assert (before.status, before.readiness) == (
        SupportStatus.PLANNED,
        Readiness.NEEDS_RECORDINGS,
    )
    add_phrases(make_phrase())
    after = services.support.sign_capability("bfi", Capability.TEXT_TO_SIGN)
    assert (after.status, after.readiness) == (SupportStatus.EXPERIMENTAL, Readiness.READY)


def test_recording_list_is_served_and_copied_with_a_pack(
    services: Services, client: TestClient, pack_copy: Any
) -> None:
    lists = client.get("/v1/sign/ukl/recording-lists").json()
    assert [item["id"] for item in lists] == ["hospital-reception"]
    kinds = {item["kind"] for item in lists[0]["items"]}
    assert kinds == {"phrase", "other_signing", "no_signing"}
    assert client.get("/v1/sign/bfi/recording-lists").json() == []

    services.registry.import_pack(pack_copy("sign/ukl"))
    assert client.get("/v1/sign/ukl/recording-lists").json() == lists


def test_recording_list_for_another_language_is_refused(services: Services, pack_copy: Any) -> None:
    source = pack_copy("sign/ukl", id="asf", iso_639_3="asf", phrase_library=None)
    with pytest.raises(EngineError, match="another language"):
        services.registry.import_pack(source)


def test_main_languages_have_the_same_kind_of_list(client: TestClient) -> None:
    for language, written in (("ukl", "uk"), ("gsg", "de"), ("ils", "en")):
        (found,) = client.get(f"/v1/sign/{language}/recording-lists").json()
        assert found["written_language"] == written
        assert len([i for i in found["items"] if i["kind"] == "phrase"]) == 60
        assert {i["kind"] for i in found["items"]} >= {"other_signing", "no_signing"}
        for item in found["items"]:
            assert set(item["texts"]) == {"uk", "de", "en"}
            assert item["group"] in found["groups"]
        assert found["review"]["status"] == "draft"
