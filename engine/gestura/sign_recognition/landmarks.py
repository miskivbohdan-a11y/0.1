"""Binary landmark frames, layout version 1.

The renderer extracts landmarks with MediaPipe Holistic and sends only these numbers; video never
reaches the engine. One frame is 1746 little-endian float32 values:

    offset  count  content
    0       1      time in milliseconds
    1       1      flags: 1 left hand, 2 right hand, 4 pose, 8 face, 16 blendshapes
    2       63     left hand, 21 points (x, y, z)
    65      63     right hand, 21 points (x, y, z)
    128     132    pose, 33 points (x, y, z, visibility)
    260     1434   face, 478 points (x, y, z)
    1694    52     face blendshape scores

Coordinates use the image height as their unit on every axis (so x runs from 0 to width/height),
which keeps distances comparable across camera formats. Absent parts are zero, flag unset.
desktop/src/renderer/src/vision/landmarks.ts writes this layout.

Stored training clips use a compact form of the same frame without the 478 face points: values
0-259 and 1694-1745, together 312. The face mesh could identify a person and is not used for
training; the 52 expression scores are kept.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

LAYOUT_VERSION = 1
FRAME_FLOATS = 1746
COMPACT_FLOATS = 312
FLAG_LEFT, FLAG_RIGHT, FLAG_POSE, FLAG_FACE, FLAG_BLENDSHAPES = 1, 2, 4, 8, 16

FloatArray = NDArray[np.float32]


@dataclass(frozen=True, slots=True)
class LandmarkSequence:
    """Consecutive frames as one array of shape (frames, FRAME_FLOATS)."""

    data: FloatArray

    @classmethod
    def from_bytes(cls, payload: bytes) -> LandmarkSequence:
        if not payload or len(payload) % (FRAME_FLOATS * 4):
            raise ValueError("payload is not a whole number of landmark frames")
        data = np.frombuffer(payload, dtype="<f4").reshape(-1, FRAME_FLOATS)
        if not np.isfinite(data).all():
            raise ValueError("landmark values must be finite")
        return cls(data)

    @classmethod
    def from_compact(cls, payload: bytes) -> LandmarkSequence:
        if not payload or len(payload) % (COMPACT_FLOATS * 4):
            raise ValueError("payload is not a whole number of compact frames")
        values = np.frombuffer(payload, dtype="<f4").reshape(-1, COMPACT_FLOATS)
        if not np.isfinite(values).all():
            raise ValueError("landmark values must be finite")
        data = np.zeros((len(values), FRAME_FLOATS), np.float32)
        data[:, :260], data[:, 1694:] = values[:, :260], values[:, 260:]
        data[:, 1] = values[:, 1].astype(np.int32) & ~FLAG_FACE
        return cls(data)

    def __len__(self) -> int:
        return len(self.data)

    @property
    def times_ms(self) -> FloatArray:
        return self.data[:, 0]

    @property
    def duration_ms(self) -> float:
        return float(self.times_ms[-1] - self.times_ms[0]) if len(self) > 1 else 0.0

    def has(self, flag: int) -> NDArray[np.bool_]:
        flags = self.data[:, 1].astype(np.int32)
        return np.asarray(flags & flag, dtype=np.bool_)

    @property
    def left_hand(self) -> FloatArray:
        return self.data[:, 2:65].reshape(-1, 21, 3)

    @property
    def right_hand(self) -> FloatArray:
        return self.data[:, 65:128].reshape(-1, 21, 3)

    @property
    def pose(self) -> FloatArray:
        return self.data[:, 128:260].reshape(-1, 33, 4)

    @property
    def face(self) -> FloatArray:
        return self.data[:, 260:1694].reshape(-1, 478, 3)

    @property
    def blendshapes(self) -> FloatArray:
        return self.data[:, 1694:1746]
