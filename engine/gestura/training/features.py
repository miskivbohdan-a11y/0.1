"""Turns landmark sequences into numbers a small model can learn from.

A clip becomes a fixed number of moments. Everything is measured relative to the signer's own
shoulders, so distance to the camera, position in the picture and body size matter little.
Hand shape, hand position, head and body posture and facial expression are all included,
because meaning in sign languages does not come from the hands alone.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from ..sign_recognition.landmarks import (
    FLAG_BLENDSHAPES,
    FLAG_LEFT,
    FLAG_POSE,
    FLAG_RIGHT,
    LandmarkSequence,
)

FEATURE_VERSION = 1
"""Raise this when features change. Models trained with another version are refused."""

GRID = 64
"""Evenly spaced moments kept from each clip."""
STEPS = 32
"""Moments the model sees at once."""
MAX_GAP_MS = 200.0

# Pose points: nose, eyes, ears, shoulders, elbows, wrists. Pairs are left, right.
_POSE = np.array([0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16])
_SHOULDERS = slice(5, 7)
_BODY = np.array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
_LEFT = slice(11, 32)
_RIGHT = slice(32, 53)
POINTS = 53
SHAPES = 52
_MIRROR = np.array([0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, *range(32, 53), *range(11, 32)])
# MediaPipe blendshape order: names that end in Left stand before or after their Right partner.
_SHAPE_PAIRS = [
    (1, 2), (4, 5), (7, 8), (9, 10), (11, 12), (13, 14), (15, 16), (17, 18), (19, 20), (21, 22),
    (28, 29), (30, 31), (33, 39), (34, 35), (36, 37), (44, 45), (46, 47), (48, 49), (50, 51),
]  # fmt: skip

F32 = NDArray[np.float32]


def _shape_mirror() -> NDArray[np.int64]:
    order = np.arange(SHAPES)
    for a, b in _SHAPE_PAIRS:
        order[a], order[b] = b, a
    return order


_MIRROR_SHAPES = _shape_mirror()


@dataclass(frozen=True, slots=True)
class Clips:
    """A batch of clips on the common time grid."""

    points: F32  # (clips, GRID, POINTS, 2)
    seen: F32  # (clips, GRID, 4): left hand, right hand, body, facial expression
    shapes: F32  # (clips, GRID, SHAPES)

    def __len__(self) -> int:
        return len(self.points)

    def take(self, index: NDArray[np.int64]) -> Clips:
        return Clips(self.points[index], self.seen[index], self.shapes[index])

    @staticmethod
    def join(clips: list[Clips]) -> Clips:
        return Clips(
            np.concatenate([c.points for c in clips]),
            np.concatenate([c.seen for c in clips]),
            np.concatenate([c.shapes for c in clips]),
        )


def _on_grid(
    times: NDArray[np.float64], valid: NDArray[np.bool_], values: F32, grid: NDArray[np.float64]
) -> tuple[F32, F32]:
    """Interpolates over short gaps. Longer gaps count as not seen."""
    out = np.zeros((len(grid), values.shape[1]), np.float32)
    if not valid.any():
        return out, np.zeros(len(grid), np.float32)
    known, data = times[valid], values[valid]
    right = np.clip(np.searchsorted(known, grid), 0, len(known) - 1)
    left = np.maximum(right - 1, 0)
    span = known[right] - known[left]
    share = np.where(span > 0, (grid - known[left]) / np.maximum(span, 1e-6), 0.0)
    share = np.clip(share, 0, 1)[:, None]
    out[:] = data[left] * (1 - share) + data[right] * share
    nearest = np.minimum(np.abs(grid - known[left]), np.abs(grid - known[right]))
    seen = nearest <= MAX_GAP_MS / 2
    out[~seen] = 0
    return out, seen.astype(np.float32)


def _trim(sequence: LandmarkSequence) -> LandmarkSequence:
    """Drops the time before and after signing, when no hand is in the picture."""
    hands = np.flatnonzero(sequence.has(FLAG_LEFT) | sequence.has(FLAG_RIGHT))
    if len(hands) < 5:
        return sequence
    return LandmarkSequence(sequence.data[hands[0] : hands[-1] + 1])


def to_clips(sequence: LandmarkSequence) -> Clips:
    sequence = _trim(sequence)
    times = sequence.times_ms.astype(np.float64)
    grid = np.linspace(times[0], times[-1], GRID)
    count = len(sequence)
    body, body_seen = _on_grid(
        times,
        sequence.has(FLAG_POSE),
        sequence.pose[:, _POSE, :2].reshape(count, -1),
        grid,
    )
    left, left_seen = _on_grid(
        times, sequence.has(FLAG_LEFT), sequence.left_hand[:, :, :2].reshape(count, -1), grid
    )
    right, right_seen = _on_grid(
        times, sequence.has(FLAG_RIGHT), sequence.right_hand[:, :, :2].reshape(count, -1), grid
    )
    shapes, shapes_seen = _on_grid(
        times, sequence.has(FLAG_BLENDSHAPES), sequence.blendshapes, grid
    )
    points = np.concatenate([body, left, right], axis=1).reshape(1, GRID, POINTS, 2)
    seen = np.stack([left_seen, right_seen, body_seen, shapes_seen], axis=1)[None]
    return Clips(points, seen, shapes[None])


def _at(values: F32, times: F32) -> F32:
    """Linear interpolation of (clips, GRID, ...) at (clips, STEPS) positions from 0 to GRID-1."""
    low = np.clip(times.astype(np.int64), 0, GRID - 2)
    share = (times - low).astype(np.float32)
    share = share.reshape(share.shape + (1,) * (values.ndim - 2))
    rows = np.arange(len(values))[:, None]
    return np.asarray(values[rows, low] * (1 - share) + values[rows, low + 1] * share, np.float32)


def describe(clips: Clips, rng: np.random.Generator | None = None) -> F32:
    """Features of shape (clips, STEPS, FEATURES). With `rng`, each clip is varied a little."""
    count = len(clips)
    times = np.tile(np.linspace(0, GRID - 1, STEPS, dtype=np.float32), (count, 1))
    if rng is not None:
        times = _vary_time(count, rng)
    seen = np.where(_at(clips.seen, times) > 0.5, 1, 0).astype(np.float32)
    points = _at(clips.points, times)
    shapes = _at(clips.shapes, times) * seen[:, :, 3:4]
    if rng is not None:
        points, seen, shapes = _vary(points, seen, shapes, rng)

    # The signer's own shoulders are the ruler. The median ignores single bad frames.
    body_seen = seen[:, :, 2] > 0
    shoulders = np.where(body_seen[:, :, None, None], points[:, :, _SHOULDERS], np.nan)
    with np.errstate(all="ignore"):
        centre = _median(shoulders.mean(axis=2, dtype=np.float32))[:, None, None, :]
        gap = _median(np.linalg.norm(shoulders[:, :, 0] - shoulders[:, :, 1], axis=2))
    width = np.where(gap > 1e-3, gap, 1.0)[:, None, None, None]
    placed = (points - centre) / width

    parts: list[F32] = [
        (placed[:, :, _BODY] * seen[:, :, 2, None, None]).reshape(count, STEPS, -1),
        seen,
        shapes,
    ]
    for side, hand in enumerate((_LEFT, _RIGHT)):
        there = seen[:, :, side, None, None]
        joints = placed[:, :, hand]
        wrist = joints[:, :, :1]
        size = np.linalg.norm(joints - wrist, axis=3).max(axis=2)[:, :, None, None]
        parts.append(((joints - wrist) / np.maximum(size, 1e-3) * there).reshape(count, STEPS, -1))
        parts.append((joints[:, :, [0, 8]] * there).reshape(count, STEPS, -1))
    return np.nan_to_num(np.concatenate(parts, axis=2), posinf=0, neginf=0).astype(np.float32)


def _median(values: F32) -> F32:
    """Median over time that ignores moments without a body, and gives 0 when there is none."""
    ordered = np.sort(values, axis=1)  # NaN comes last
    known = (~np.isnan(ordered)).sum(axis=1, keepdims=True)
    low = np.take_along_axis(ordered, np.maximum((known - 1) // 2, 0), axis=1)
    high = np.take_along_axis(ordered, np.minimum(known // 2, values.shape[1] - 1), axis=1)
    middle = np.where(known > 0, (low + high) / 2, 0).squeeze(1)
    return np.asarray(middle, np.float32)


def _vary_time(count: int, rng: np.random.Generator) -> F32:
    """Other people start earlier, stop later, and sign some parts faster than others."""
    start = rng.uniform(0, 0.12, (count, 1))
    end = rng.uniform(0.88, 1, (count, 1))
    pace = np.cumsum(np.exp(rng.normal(0, 0.35, (count, 4))).repeat(STEPS // 4, axis=1), axis=1)
    pace = (pace - pace[:, :1]) / (pace[:, -1:] - pace[:, :1])
    return np.asarray((start + pace * (end - start)) * (GRID - 1), np.float32)


def _vary(points: F32, seen: F32, shapes: F32, rng: np.random.Generator) -> tuple[F32, F32, F32]:
    count = len(points)
    # A tilted camera, another body shape, a slightly different angle.
    angle = rng.normal(0, 0.08, count)
    matrix = np.stack(
        [
            np.stack([np.cos(angle), -np.sin(angle) + rng.normal(0, 0.06, count)], axis=1),
            np.stack([np.sin(angle), np.cos(angle)], axis=1),
        ],
        axis=1,
    ) * rng.uniform(0.85, 1.15, (count, 1, 2))
    points = np.asarray(points @ matrix[:, None], np.float32)
    # Hands move a little apart from the body and tracking is never exact.
    points[:, :, 11:32] += rng.normal(0, 0.012, (count, 1, 1, 2)).astype(np.float32)
    points[:, :, 32:53] += rng.normal(0, 0.012, (count, 1, 1, 2)).astype(np.float32)
    points += rng.normal(0, 0.002, points.shape).astype(np.float32)

    # Left-handed people sign mirrored.
    flip = rng.random(count) < 0.25
    points[flip] = points[flip][:, :, _MIRROR]
    points[flip, :, :, 0] *= -1
    seen, shapes = seen.copy(), shapes.copy()
    seen[flip] = seen[flip][:, :, [1, 0, 2, 3]]
    shapes[flip] = shapes[flip][:, :, _MIRROR_SHAPES]

    # Tracking loses a hand for a moment, and faces are sometimes not measured at all.
    for side in range(2):
        lost = rng.random(count) < 0.2
        at = rng.integers(0, STEPS - 4, count)
        for index in np.flatnonzero(lost):
            seen[index, at[index] : at[index] + 4, side] = 0
    faceless = rng.random(count) < 0.25
    seen[faceless, :, 3] = 0
    shapes[faceless] = 0
    return points, seen, shapes


FEATURES = describe(
    Clips(
        np.zeros((1, GRID, POINTS, 2), np.float32),
        np.zeros((1, GRID, 4), np.float32),
        np.zeros((1, GRID, SHAPES), np.float32),
    )
).shape[2]
