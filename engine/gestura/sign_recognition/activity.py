"""Finds when someone is signing and describes the movement. It does not recognise signs.

These are geometric measurements over time. They split a continuous stream into utterances for a
recognition model and give feedback about camera framing. A "head shake" here is a movement
of the head, not a claim that the signer negated something.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from ..contracts import Model
from .landmarks import (
    FLAG_BLENDSHAPES,
    FLAG_FACE,
    FLAG_LEFT,
    FLAG_POSE,
    FLAG_RIGHT,
    FloatArray,
    LandmarkSequence,
)

START_SPEED = 0.9  # shoulder widths per second
STOP_SPEED = 0.35
START_AFTER_MS = 160.0
STOP_AFTER_MS = 700.0
MIN_SEGMENT_MS = 400.0
MAX_SEGMENT_MS = 20_000.0
_GAP_MS = 500.0
_SMOOTHING = 0.5

_NOSE, _L_EAR, _R_EAR, _L_SHOULDER, _R_SHOULDER = 0, 7, 8, 11, 12
_FOREHEAD, _CHIN = 10, 152
_JAW_OPEN, _BROW_INNER_UP, _BROW_UP_LEFT, _BROW_UP_RIGHT = 25, 3, 4, 5


class MovementCues(Model):
    """Measured movements in one segment. Descriptive only, never a translation."""

    hands_used: int
    head_shake: bool
    head_nod: bool
    brows_raised: bool
    mouth_movement: bool


class TrackingQuality(Model):
    """Share of frames, from 0 to 1, in which each body part was visible."""

    hands: float
    face: float
    upper_body: float

    @property
    def sufficient(self) -> bool:
        return self.hands >= 0.6 and self.face >= 0.6 and self.upper_body >= 0.6


@dataclass(frozen=True, slots=True)
class SignSegment:
    sequence: LandmarkSequence
    cues: MovementCues
    quality: TrackingQuality


def _hand_positions(frame: FloatArray) -> tuple[FloatArray | None, FloatArray | None, float]:
    """Wrist positions in shoulder widths, relative to the shoulders."""
    flags = int(frame[1])
    if not flags & FLAG_POSE:
        return None, None, 0.0
    pose = frame[128:260].reshape(33, 4)
    left, right = pose[_L_SHOULDER, :2], pose[_R_SHOULDER, :2]
    width = float(np.linalg.norm(left - right))
    if width < 1e-3:
        return None, None, 0.0
    centre = (left + right) / 2
    left_wrist = (frame[2:4] - centre) / width if flags & FLAG_LEFT else None
    right_wrist = (frame[65:67] - centre) / width if flags & FLAG_RIGHT else None
    return left_wrist, right_wrist, width


class ActivitySegmenter:
    """Consumes frames one by one and returns a segment when an utterance ends."""

    def __init__(self) -> None:
        self._previous: FloatArray | None = None
        self._speed = 0.0
        self._above_since: float | None = None
        self._last_active = 0.0
        self._segment: list[FloatArray] | None = None
        self._lead_in: deque[FloatArray] = deque(maxlen=8)

    @property
    def signing(self) -> bool:
        return self._segment is not None

    def push(self, frame: FloatArray) -> SignSegment | None:
        now = float(frame[0])
        previous, self._previous = self._previous, frame
        if previous is not None and not 0 < now - float(previous[0]) < _GAP_MS:
            finished = self._finish()
            self._speed, self._above_since = 0.0, None
            self._lead_in.clear()
            return finished
        self._speed += _SMOOTHING * (self._raw_speed(previous, frame) - self._speed)

        if self._segment is None:
            self._lead_in.append(frame)
            if self._speed < START_SPEED:
                self._above_since = None
            elif self._above_since is None:
                self._above_since = now
            elif now - self._above_since >= START_AFTER_MS:
                self._segment = list(self._lead_in)
                self._last_active = now
            return None

        self._segment.append(frame)
        if self._speed >= STOP_SPEED:
            self._last_active = now
        too_long = now - float(self._segment[0][0]) >= MAX_SEGMENT_MS
        if too_long or now - self._last_active >= STOP_AFTER_MS:
            return self._finish()
        return None

    def flush(self) -> SignSegment | None:
        return self._finish()

    def _finish(self) -> SignSegment | None:
        frames, self._segment, self._above_since = self._segment, None, None
        self._lead_in.clear()
        if not frames:
            return None
        end = self._last_active + 150
        sequence = LandmarkSequence(np.stack([f for f in frames if f[0] <= end] or frames))
        if sequence.duration_ms < MIN_SEGMENT_MS:
            return None
        return SignSegment(sequence, measure_cues(sequence), measure_quality(sequence))

    @staticmethod
    def _raw_speed(previous: FloatArray | None, frame: FloatArray) -> float:
        if previous is None:
            return 0.0
        seconds = (float(frame[0]) - float(previous[0])) / 1000
        before, after = _hand_positions(previous), _hand_positions(frame)
        speeds = [
            float(np.linalg.norm(b - a)) / seconds
            for a, b in zip(before[:2], after[:2], strict=True)
            if a is not None and b is not None
        ]
        return max(speeds, default=0.0)


def measure_quality(sequence: LandmarkSequence) -> TrackingQuality:
    hands = sequence.has(FLAG_LEFT) | sequence.has(FLAG_RIGHT)
    return TrackingQuality(
        hands=round(float(hands.mean()), 3),
        face=round(float(sequence.has(FLAG_FACE).mean()), 3),
        upper_body=round(float(sequence.has(FLAG_POSE).mean()), 3),
    )


def _oscillates(values: NDArray[Any], amplitude: float) -> bool:
    """True when a signal swings back and forth at least twice, not just once."""
    if values.size < 6:
        return False
    centred = values - np.median(values)
    states = np.where(centred > amplitude, 1, np.where(centred < -amplitude, -1, 0))
    states = states[states != 0]
    return bool(np.count_nonzero(np.diff(states)) >= 2)


def measure_cues(sequence: LandmarkSequence) -> MovementCues:
    pose, posed = sequence.pose, sequence.has(FLAG_POSE)
    face, faced = sequence.face, sequence.has(FLAG_FACE)
    shapes = sequence.blendshapes[sequence.has(FLAG_BLENDSHAPES)]

    ears = np.abs(pose[posed, _L_EAR, 0] - pose[posed, _R_EAR, 0])
    middle = (pose[posed, _L_EAR, 0] + pose[posed, _R_EAR, 0]) / 2
    yaw = (pose[posed, _NOSE, 0] - middle) / np.maximum(ears, 1e-3)

    # Nose height between forehead and chin changes when the head tips forwards.
    height = np.maximum(np.abs(face[faced, _CHIN, 1] - face[faced, _FOREHEAD, 1]), 1e-3)
    pitch = (face[faced, 1, 1] - face[faced, _FOREHEAD, 1]) / height

    brows = shapes[:, [_BROW_INNER_UP, _BROW_UP_LEFT, _BROW_UP_RIGHT]].mean(axis=1)
    return MovementCues(
        hands_used=int(sequence.has(FLAG_LEFT).mean() > 0.4)
        + int(sequence.has(FLAG_RIGHT).mean() > 0.4),
        head_shake=_oscillates(yaw, 0.12),
        head_nod=_oscillates(pitch, 0.04),
        brows_raised=bool(brows.size and np.percentile(brows, 80) > 0.4),
        mouth_movement=bool(shapes.size and shapes[:, _JAW_OPEN].std() > 0.06),
    )
