"""Speech synthesis interface. Implement `SpeechSynthesizer` to add another engine."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

import numpy as np
from numpy.typing import NDArray


@dataclass(frozen=True, slots=True)
class SynthesizedSpeech:
    samples: NDArray[np.float32]
    sample_rate: int
    skipped_characters: str
    """Characters the voice cannot pronounce. The user must be told: audio alone hides them."""

    @property
    def duration_ms(self) -> int:
        return round(1000 * self.samples.size / self.sample_rate)


class SpeechSynthesizer(Protocol):
    def synthesize(self, text: str, *, speaker: int, speed: float) -> SynthesizedSpeech: ...
