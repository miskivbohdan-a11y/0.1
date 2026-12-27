"""Training on made-up movement. This proves the mechanism, not the quality for a sign language."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from gestura.contracts import Capability, EngineError, Reason, SupportStatus
from gestura.services import Services
from gestura.sign_recognition.activity import SignSegment, measure_cues, measure_quality
from gestura.sign_recognition.landmarks import (
    COMPACT_FLOATS,
    FLAG_FACE,
    FLAG_LEFT,
    FLAG_POSE,
    FLAG_RIGHT,
    LandmarkSequence,
)
from gestura.training.features import Clips, _median, describe, to_clips
from gestura.training.network import Network, loss_gradient
from gestura.training.store import Message, PhraseModelStore, SourceCredit
from gestura.training.trainer import REJECT, Trained, split_signers, train

WORDS = ["circle", "wave", "push"]
STEPS = 100


def clip(word: str, signer: int, take: int) -> bytes:
    """One hand moves along a path that belongs to the word; every signer has their own body."""
    rng = np.random.default_rng([WORDS.index(word) if word in WORDS else 9, signer, take])
    body = np.random.default_rng(signer)
    count = int(rng.integers(35, 60))
    share = np.linspace(0, 1, count)
    scale, place = body.uniform(0.6, 1.3), body.uniform(-0.2, 0.2)
    path = {
        "circle": (np.cos(share * 6.28) * 0.15, np.sin(share * 6.28) * 0.15),
        "wave": (np.sin(share * 18) * 0.12, np.full(count, 0.3)),
        "push": (np.zeros(count), share * 0.5 - 0.3),
    }.get(word, tuple(np.cumsum(rng.normal(0, 0.03, (2, count)), axis=1)))
    data = np.zeros((count, COMPACT_FLOATS), np.float32)
    data[:, 0] = np.arange(count) * 40
    data[:, 1] = FLAG_LEFT | FLAG_RIGHT | FLAG_POSE

    def put(offset: int, x: Any, y: Any) -> None:
        data[:, offset] = 0.8 + place + scale * x + rng.normal(0, 0.003, count)
        data[:, offset + 1] = 0.5 + scale * y + rng.normal(0, 0.003, count)

    for point in range(33):
        put(128 + point * 4, 0.0, -0.2)
    for point, x in ((11, -0.2), (12, 0.2)):
        put(128 + point * 4, x, 0.0)
    for point in range(21):
        put(2 + point * 3, 0.3 + point * 0.004, 0.4)
        put(65 + point * 3, path[0] - 0.2 + point * 0.004, path[1] + point * 0.002)
    return data.astype("<f4").tobytes()


def dataset(signers: int, takes: int = 4) -> tuple[Clips, list[str], list[str]]:
    rows = [
        (word, who, take)
        for who in range(signers)
        for word in [*WORDS, REJECT]
        for take in range(takes)
    ]
    clips = [to_clips(LandmarkSequence.from_compact(clip(*row))) for row in rows]
    return Clips.join(clips), [row[0] for row in rows], [f"video:l{row[1]}" for row in rows]


@pytest.fixture(scope="module")
def trained() -> Trained:
    return train(*dataset(4), steps=STEPS)


MESSAGES = [Message(id=word, texts={"uk": f"Слово {word}"}) for word in WORDS]
SOURCE = SourceCredit(title="Lesson", creator="Somebody", basis="cc-by-nc")


def test_gradient_matches_finite_differences() -> None:
    rng = np.random.default_rng(0)
    network = Network.create(5, 6, 3, rng)
    x = rng.normal(size=(4, 32, 5))
    wanted, weight = np.eye(3)[[0, 1, 2, 0]], np.ones(4)
    for name, value in network.weights.items():
        network.weights[name] = value.astype(np.float64)

    def loss() -> float:
        scores, _ = network.forward(x)
        return float(loss_gradient(scores, wanted, weight)[0])

    scores, tape = network.forward(x)
    gradients = network.backward(loss_gradient(scores, wanted, weight)[1], tape)
    for name, value in network.weights.items():
        place = tuple(rng.integers(0, size) for size in value.shape)
        original = value[place]
        value[place] = original + 1e-6
        above = loss()
        value[place] = original - 1e-6
        below = loss()
        value[place] = original
        assert gradients[name][place] == pytest.approx((above - below) / 2e-6, abs=1e-6), name


def test_position_and_size_in_the_picture_do_not_matter() -> None:
    values = np.frombuffer(clip("wave", 0, 0), "<f4").reshape(-1, COMPACT_FLOATS).copy()
    moved = values.copy()
    for start, end, step in ((2, 128, 3), (128, 260, 4)):
        moved[:, start:end:step] = moved[:, start:end:step] * 0.5 + 0.4
        moved[:, start + 1 : end : step] = moved[:, start + 1 : end : step] * 0.5 + 0.1
    near, far = (
        describe(to_clips(LandmarkSequence.from_compact(v.tobytes()))) for v in (values, moved)
    )
    np.testing.assert_allclose(near, far, atol=1e-3)


def test_compact_frames_carry_no_face_points() -> None:
    values = np.ones((3, COMPACT_FLOATS), "<f4")
    values[:, 1] = 31
    sequence = LandmarkSequence.from_compact(values.tobytes())
    assert not sequence.data[:, 260:1694].any()
    assert not sequence.has(8).any()
    assert sequence.has(16).all()
    with pytest.raises(ValueError, match="whole number"):
        LandmarkSequence.from_compact(b"1234")


def test_people_are_never_split_between_training_and_test() -> None:
    signers = ["a"] * 10 + ["b"] * 5 + ["c"] * 4 + ["d"]
    groups = split_signers(signers, 2)
    assert groups[0].isdisjoint(groups[1])
    assert groups[0] | groups[1] == set("abcd")


def test_learns_messages_from_other_people(trained: Trained) -> None:
    report = trained.report
    assert (report.signers, report.messages, report.tested) == (4, 3, 48)
    assert report.accuracy is not None and report.accuracy > 0.8
    assert report.usable and report.precision is not None and report.precision >= 0.9
    assert report.false_alarms is not None


def test_median_ignores_missing_moments() -> None:
    values = np.random.default_rng(0).normal(size=(3, 7, 2)).astype(np.float32)
    values[0, 2:4] = np.nan
    values[1, 0] = np.nan
    np.testing.assert_allclose(_median(values), np.nanmedian(values, axis=1), rtol=1e-6)
    assert not _median(np.full((1, 7, 2), np.nan, np.float32)).any()


def test_labels_without_meaning_give_no_usable_model() -> None:
    clips, labels, signers = dataset(4)
    shuffled = np.random.default_rng(1).permutation(labels).tolist()
    report = train(clips, shuffled, signers, steps=STEPS).report
    assert report.accuracy is not None and report.accuracy < 0.6
    assert not report.usable


def test_one_person_gives_no_result(tmp_path: Path) -> None:
    clips, labels, signers = dataset(1, takes=8)
    result = train(clips, labels, signers, steps=STEPS)
    assert (result.report.tested, result.report.accuracy) == (0, None)
    store = PhraseModelStore(tmp_path)
    store.save("ukl", result, MESSAGES, [])
    with pytest.raises(EngineError, match="does not allow"):
        store.enable("ukl", True)
    assert store.active("ukl") is None


def test_rare_messages_are_left_out() -> None:
    clips, labels, signers = dataset(2)
    labels[0] = "rare"
    report = train(clips, labels, signers, steps=50).report
    assert report.left_out == ["rare"]
    with pytest.raises(EngineError, match="At least two"):
        train(clips, ["wave"] * len(labels), signers, steps=50)


def test_model_survives_a_restart_and_can_be_removed(tmp_path: Path, trained: Trained) -> None:
    store = PhraseModelStore(tmp_path)
    card = store.save("ukl", trained, MESSAGES, [SOURCE])
    assert not card.enabled and not card.commercial_use
    assert store.active("ukl") is None
    store.enable("ukl", True)

    fresh = PhraseModelStore(tmp_path).active("ukl")
    assert fresh is not None
    sequence = LandmarkSequence.from_compact(clip("circle", 0, 0))
    message, confidence = fresh.recognise(sequence)
    assert message is not None and message.id == "circle"
    assert confidence == pytest.approx(trained.predict(to_clips(sequence)).max(), abs=1e-5)

    store.remove("ukl")
    assert store.card("ukl") is None and store.active("ukl") is None
    assert list(tmp_path.iterdir()) == []


def test_a_model_from_another_version_is_ignored(tmp_path: Path, trained: Trained) -> None:
    store = PhraseModelStore(tmp_path)
    store.save("ukl", trained, MESSAGES, [])
    path = tmp_path / "ukl" / "model.json"
    path.write_text(json.dumps(json.loads(path.read_text("utf-8")) | {"feature_version": 0}))
    assert store.card("ukl") is None


def test_live_translation_uses_the_model_only_when_sure(
    services: Services, trained: Trained
) -> None:
    before = services.support.sign_capability("ukl", Capability.SIGN_TO_TEXT)
    assert before.status is not SupportStatus.EXPERIMENTAL
    services.phrase_models.save("ukl", trained, MESSAGES, [])
    services.phrase_models.enable("ukl", True)
    after = services.support.sign_capability("ukl", Capability.SIGN_TO_TEXT)
    assert (after.status, after.provider) == (SupportStatus.EXPERIMENTAL, "phrase-model")
    other = services.support.sign_capability("gsg", Capability.SIGN_TO_TEXT)
    assert other.status is not SupportStatus.EXPERIMENTAL

    model = services.phrase_models.active("ukl")
    assert model is not None and model.card.report.threshold is not None
    outcomes = [
        _translate(services, clip(word, 7, take)) for word in [*WORDS, REJECT] for take in range(6)
    ]
    expected = [f"Слово {word}" for word in np.repeat([*WORDS, REJECT], 6)]
    answers = [(o.text, text) for o, text in zip(outcomes, expected, strict=True) if o.text]
    assert len(answers) >= 6
    assert sum(text == wanted for text, wanted in answers) / len(answers) >= 0.9
    for outcome in outcomes:
        assert (outcome.text is None) == (outcome.reason is not None)
        if outcome.text is None:
            assert outcome.reason is Reason.NOT_IN_LIST
    missing = _translate(services, clip("circle", 0, 0), "de")
    assert (missing.text, missing.reason) == (None, Reason.NO_TEXT_IN_LANGUAGE)


def _translate(services: Services, payload: bytes, written_language: str = "uk") -> Any:
    data = LandmarkSequence.from_compact(payload).data.copy()
    data[:, 1] = FLAG_LEFT | FLAG_RIGHT | FLAG_POSE | FLAG_FACE
    sequence = LandmarkSequence(data)
    segment = SignSegment(sequence, measure_cues(sequence), measure_quality(sequence))
    return services.sign_to_text.run(
        segment, sign_language="ukl", written_language=written_language, variant=None
    )


def test_training_over_the_api(client: TestClient) -> None:
    assert client.get("/v1/training").json() is None
    assert client.get("/v1/sign/ukl/model").json() is None
    body = {
        "sign_language": "ukl",
        "messages": [m.model_dump() for m in MESSAGES],
        "sources": [SOURCE.model_dump()],
    }
    job = client.post("/v1/training", json=body).json()
    url = f"/v1/training/{job['id']}"
    bad = client.post(f"{url}/clips?signer=x&message=wave", content=b"123")
    assert (bad.status_code, bad.json()["code"]) == (400, "bad_landmarks")
    unknown = client.post(f"{url}/clips?signer=x&message=nope", content=clip("wave", 0, 0))
    assert unknown.json()["code"] == "unknown_message"

    for word in [*WORDS, REJECT]:
        for signer in range(2):
            for take in range(4):
                params = {"signer": f"video:l{signer}"}
                if word != REJECT:
                    params["message"] = word
                sent = client.post(f"{url}/clips", params=params, content=clip(word, signer, take))
                assert sent.status_code == 204
    assert client.post(f"{url}/start").json()["state"] == "training"
    assert client.post("/v1/training", json=body).json()["code"] == "busy"
    deadline = time.monotonic() + 100
    while (state := client.get("/v1/training").json())["state"] == "training":
        assert time.monotonic() < deadline
        time.sleep(0.2)
    assert (state["state"], state["error"]) == ("done", None)
    card = client.get("/v1/sign/ukl/model").json()
    assert card["report"]["signers"] == 2 and card["sources"] == [SOURCE.model_dump()]
    assert client.delete("/v1/sign/ukl/model").status_code == 204
    assert client.get("/v1/sign/ukl/model").json() is None


def test_training_can_be_stopped(client: TestClient) -> None:
    body = {"sign_language": "ukl", "messages": [m.model_dump() for m in MESSAGES], "sources": []}
    job = client.post("/v1/training", json=body).json()
    url = f"/v1/training/{job['id']}"
    for word in WORDS:
        for take in range(4):
            client.post(f"{url}/clips?signer=a&message={word}", content=clip(word, 0, take))
    client.post(f"{url}/start")
    assert client.delete(url).status_code == 204
    deadline = time.monotonic() + 20
    while (state := client.get("/v1/training").json())["state"] == "training":
        assert time.monotonic() < deadline
        time.sleep(0.05)
    assert state["error"] == "stopped"
    assert client.get("/v1/sign/ukl/model").json() is None
