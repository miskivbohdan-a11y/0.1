"""Routing and translation behaviour, above all: never guess."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import numpy as np
import pytest

from gestura.config import EngineConfig
from gestura.contracts import EngineError, OutcomeStatus, Readiness, Reason, SupportStatus
from gestura.pipeline.router import Mode
from gestura.services import Services, build_services
from gestura.sign_recognition.activity import SignSegment, measure_cues, measure_quality
from gestura.sign_recognition.base import RecognitionResult
from gestura.sign_recognition.landmarks import FLAG_FACE, FLAG_LEFT, FLAG_POSE, LandmarkSequence
from gestura.sign_to_text.base import SignToTextResult
from gestura.text_to_sign.phrase_library import normalize

from .conftest import make_phrase


def translate(services: Services, text: str, **changes: Any) -> Any:
    arguments = {
        "written_language": "en",
        "sign_language": "bfi",
        "variant": None,
        "source_confirmed": True,
    }
    return services.text_to_sign.run(text, **(arguments | changes))


# --- Text to sign -----------------------------------------------------------------------------


def test_without_recordings_nothing_is_signed(services: Services) -> None:
    outcome = translate(services, "Hello")
    assert (outcome.status, outcome.reason) == (OutcomeStatus.UNAVAILABLE, Reason.NO_RECORDINGS)
    assert outcome.output is None


@pytest.mark.parametrize(
    "text", ["Where is the station?", "  where is the STATION ", "“Where is the station”!"]
)
def test_a_complete_phrase_plays_its_recording(
    services: Services, add_phrases: Any, text: str
) -> None:
    add_phrases(make_phrase())
    outcome = translate(services, text)
    assert outcome.status is OutcomeStatus.OK
    assert outcome.output.phrase_id == "test-card"
    assert outcome.output.signer_credit == "Test Signer"


def test_opposite_meaning_is_never_played(services: Services, add_phrases: Any) -> None:
    add_phrases(make_phrase(meanings={"en": ["I am allergic to nuts"]}))
    outcome = translate(services, "I am not allergic to nuts")
    assert outcome.status is OutcomeStatus.UNCERTAIN
    assert outcome.reason is Reason.SIMILAR_PHRASES_ONLY
    assert outcome.output is None
    assert outcome.suggestions[0].meaning == "I am allergic to nuts"


def test_phrases_are_never_joined(services: Services, add_phrases: Any) -> None:
    add_phrases(
        make_phrase(id="hello", meanings={"en": ["Hello"]}),
        make_phrase(id="station", meanings={"en": ["Station"]}),
    )
    outcome = translate(services, "Hello station")
    assert outcome.status is not OutcomeStatus.OK
    assert outcome.output is None


def test_unrelated_text_is_unavailable(services: Services, add_phrases: Any) -> None:
    add_phrases(make_phrase())
    assert translate(services, "My dog ate homework").reason is Reason.NO_PHRASE_MATCH


def test_sign_languages_do_not_share_recordings(services: Services, add_phrases: Any) -> None:
    add_phrases(make_phrase(), sign_language="bfi")
    outcome = translate(services, "Where is the station?", sign_language="ase")
    assert outcome.reason is Reason.NO_RECORDINGS


def test_draft_recordings_are_not_played(services: Services, add_phrases: Any) -> None:
    add_phrases(make_phrase(review={"status": "draft"}))
    assert translate(services, "Where is the station?").reason is Reason.NO_RECORDINGS


def test_other_regional_variant_is_not_used(services: Services, add_phrases: Any) -> None:
    add_phrases(
        make_phrase(variant="sgg-CH-BE", meanings={"de": ["Guten Tag"]}), sign_language="sgg"
    )
    german = {"written_language": "de", "sign_language": "sgg"}
    assert (
        translate(services, "Guten Tag", variant="sgg-CH-BE", **german).status is OutcomeStatus.OK
    )
    zurich = translate(services, "Guten Tag", variant="sgg-CH-ZH", **german)
    assert zurich.reason is Reason.NO_RECORDINGS


def test_uncertain_speech_is_not_signed(services: Services, add_phrases: Any) -> None:
    add_phrases(make_phrase())
    outcome = translate(services, "Where is the station?", source_confirmed=False)
    assert (outcome.status, outcome.reason) == (
        OutcomeStatus.UNCERTAIN,
        Reason.SOURCE_NOT_CONFIRMED,
    )


def test_normalize_keeps_ukrainian_apostrophes_and_words() -> None:
    assert normalize("П’ять  хвилин, будь ласка!") == "п'ять хвилин будь ласка"


# --- Routing ----------------------------------------------------------------------------------


def test_route_names_the_missing_piece(services: Services) -> None:
    route = services.router.resolve(Mode.SPEECH_TO_SIGN, "uk", "ukl")
    assert not route.runnable
    assert [s.readiness for s in route.stages] == [
        Readiness.NEEDS_MODEL,
        Readiness.NEEDS_RECORDINGS,
        Readiness.NEEDS_RECORDINGS,
    ]


def test_weakest_stage_decides_the_status(services: Services) -> None:
    route = services.router.resolve(Mode.SIGN_TO_SPEECH, "uk", "ukl")
    assert route.status is SupportStatus.UNAVAILABLE


def test_unusual_pairs_are_flagged(services: Services) -> None:
    assert services.router.resolve(Mode.SPEECH_TO_SIGN, "de", "sgg").common_pair
    assert not services.router.resolve(Mode.SPEECH_TO_SIGN, "gsw", "sgg").common_pair


def test_unknown_languages_are_errors(services: Services) -> None:
    with pytest.raises(EngineError):
        services.router.resolve(Mode.CAPTIONS, "xx", None)
    with pytest.raises(EngineError):
        services.router.resolve(Mode.SIGN_TO_TEXT, "uk", "xx")


# --- Sign to text -----------------------------------------------------------------------------


def _segment(*, face: bool = True) -> SignSegment:
    data = np.zeros((30, 1746), dtype=np.float32)
    data[:, 0] = np.arange(30) * 40
    data[:, 1] = FLAG_LEFT | FLAG_POSE | (FLAG_FACE if face else 0)
    sequence = LandmarkSequence(data)
    return SignSegment(sequence, measure_cues(sequence), measure_quality(sequence))


def _run(services: Services, segment: SignSegment) -> Any:
    return services.sign_to_text.run(
        segment, sign_language="bfi", written_language="en", variant=None
    )


def test_signing_without_a_model_is_unavailable(services: Services) -> None:
    outcome = _run(services, _segment())
    assert (outcome.status, outcome.reason) == (OutcomeStatus.UNAVAILABLE, Reason.NO_PROVIDER)
    assert outcome.text is None


class _StubModel:
    """Stands in for a trained model, only to check how results are routed."""

    def __init__(self, confidence: float) -> None:
        self.confidence = confidence

    def recognize(self, sequence: LandmarkSequence, *, variant: str | None) -> RecognitionResult:
        if self.confidence < 0:
            raise RuntimeError("broken model")
        return RecognitionResult(representation=None, confidence=self.confidence)

    def translate(self, recognition: RecognitionResult, **_: str) -> SignToTextResult:
        return SignToTextResult(text="stub text", confidence=self.confidence)


@pytest.fixture
def with_stub(config: EngineConfig, pack_copy: Any) -> Iterator[Any]:
    def build(confidence: float) -> Services:
        capability = {
            "status": "experimental", "provider": "stub", "models": [], "options": {}, "notes": "",
        }  # fmt: skip
        stub = _StubModel(confidence)
        services = build_services(
            config, recognizers={"stub": lambda _: stub}, translators={"stub": lambda _: stub}
        )
        capabilities = {
            name: view.model_dump(mode="json")
            for name, view in services.registry.sign("bfi").capabilities.items()
        }
        capabilities |= {"sign_recognition": capability, "sign_to_text": capability}
        services.registry.import_pack(pack_copy("sign/bfi", capabilities=capabilities))
        return services

    yield build


def test_a_registered_model_is_used(with_stub: Any) -> None:
    services = with_stub(0.95)
    outcome = _run(services, _segment())
    assert (outcome.status, outcome.text) == (OutcomeStatus.OK, "stub text")
    assert services.router.resolve(Mode.SIGN_TO_TEXT, "en", "bfi").runnable


def test_low_confidence_needs_confirmation(with_stub: Any) -> None:
    outcome = _run(with_stub(0.5), _segment())
    assert (outcome.status, outcome.reason) == (OutcomeStatus.UNCERTAIN, Reason.LOW_CONFIDENCE)


def test_missing_face_is_not_translated(with_stub: Any) -> None:
    outcome = _run(with_stub(0.95), _segment(face=False))
    assert (outcome.reason, outcome.text) == (Reason.POOR_TRACKING, None)


def test_model_failure_is_reported(with_stub: Any) -> None:
    outcome = _run(with_stub(-1), _segment())
    assert (outcome.status, outcome.reason) == (
        OutcomeStatus.UNAVAILABLE,
        Reason.PROVIDER_FAILED,
    )
