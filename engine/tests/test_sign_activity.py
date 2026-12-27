"""Temporal movement analysis on synthetic landmarks with known motion."""

from __future__ import annotations

import numpy as np
import pytest

from gestura.sign_recognition.activity import ActivitySegmenter, SignSegment
from gestura.sign_recognition.landmarks import FRAME_FLOATS, LandmarkSequence

FPS = 25


def frames(
    seconds: float,
    *,
    start_ms: float = 0,
    hand_hz: float = 0,
    shake_hz: float = 0,
    nod_hz: float = 0,
    brows: float = 0.0,
    hands: bool = True,
) -> np.ndarray:
    count = int(seconds * FPS)
    time = np.arange(count) / FPS
    data = np.zeros((count, FRAME_FLOATS), dtype=np.float32)
    data[:, 0] = start_ms + time * 1000
    data[:, 1] = (3 if hands else 0) | 4 | 8 | 16
    for offset, x in ((2, 0.6), (65, 0.4)):
        data[:, offset] = x + 0.1 * np.sin(2 * np.pi * hand_hz * time)
        data[:, offset + 1] = 0.6
    pose = data[:, 128:260].reshape(count, 33, 4)
    pose[:, 11, :2], pose[:, 12, :2] = (0.65, 0.5), (0.35, 0.5)
    pose[:, 7, 0], pose[:, 8, 0] = 0.55, 0.45
    pose[:, 0, 0] = 0.5 + 0.03 * np.sin(2 * np.pi * shake_hz * time)
    face = data[:, 260:1694].reshape(count, 478, 3)
    face[:, 10, 1], face[:, 152, 1] = 0.2, 0.4
    face[:, 1, 1] = 0.3 + 0.02 * np.sin(2 * np.pi * nod_hz * time)
    data[:, 1694 + 3 : 1694 + 6] = brows
    return data


def run(*parts: np.ndarray) -> list[SignSegment]:
    segmenter = ActivitySegmenter()
    found = [segmenter.push(frame) for part in parts for frame in part]
    return [s for s in [*found, segmenter.flush()] if s]


def test_still_hands_are_not_signing() -> None:
    assert run(frames(4)) == []


def test_one_utterance_between_pauses() -> None:
    segments = run(frames(1), frames(2, start_ms=1000, hand_hz=1.5), frames(2, start_ms=3000))
    assert len(segments) == 1
    assert 1800 < segments[0].sequence.duration_ms < 2700
    assert segments[0].cues.hands_used == 2
    assert segments[0].quality.sufficient


def test_two_utterances_are_separated() -> None:
    segments = run(
        frames(1.5, hand_hz=1.5),
        frames(1.5, start_ms=1500),
        frames(1.5, start_ms=3000, hand_hz=1.5),
        frames(1.5, start_ms=4500),
    )
    assert len(segments) == 2


def test_long_signing_is_split() -> None:
    assert len(run(frames(45, hand_hz=1.5))) == 3


@pytest.mark.parametrize(
    ("motion", "cue"),
    [
        ({"shake_hz": 1.5}, "head_shake"),
        ({"nod_hz": 1.5}, "head_nod"),
        ({"brows": 0.8}, "brows_raised"),
    ],
)
def test_non_manual_movement_is_measured(motion: dict[str, float], cue: str) -> None:
    still = run(frames(2, hand_hz=1.5))[0].cues.model_dump()
    moving = run(frames(2, hand_hz=1.5, **motion))[0].cues.model_dump()
    assert still[cue] is False
    assert moving == still | {cue: True}


def test_a_gap_in_the_camera_ends_the_utterance() -> None:
    segments = run(frames(1.5, hand_hz=1.5), frames(1.5, start_ms=9000, hand_hz=1.5))
    assert len(segments) == 2


@pytest.mark.parametrize("payload", [b"", b"1234", b"\0" * (FRAME_FLOATS * 4 - 4)])
def test_malformed_frames_are_rejected(payload: bytes) -> None:
    with pytest.raises(ValueError, match="whole number"):
        LandmarkSequence.from_bytes(payload)


def test_non_finite_values_are_rejected() -> None:
    data = np.full(FRAME_FLOATS, np.nan, dtype="<f4")
    with pytest.raises(ValueError, match="finite"):
        LandmarkSequence.from_bytes(data.tobytes())
