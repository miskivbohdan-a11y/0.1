"""Text-to-sign interfaces.

A translator turns a complete written message into a *sign plan* that respects the grammar of
the target sign language. Looking words up one by one and joining the clips is not translation,
and no provider in this project may do that.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from ..contracts import OutcomeStatus, Reason


@dataclass(frozen=True, slots=True)
class PhraseSuggestion:
    phrase_id: str
    meaning: str
    similarity: float


@dataclass(frozen=True, slots=True)
class SignPlan:
    """What to sign. `phrase_id` is one whole recorded message.

    A future grammar-aware model can add its own fields, for example a gloss sequence with
    non-manual markers, together with a `SignGenerator` that understands them.
    """

    phrase_id: str


@dataclass(frozen=True, slots=True)
class TextToSignResult:
    status: OutcomeStatus
    plan: SignPlan | None = None
    reason: Reason | None = None
    suggestions: tuple[PhraseSuggestion, ...] = ()


class TextToSignTranslator(Protocol):
    def translate(
        self, text: str, *, written_language: str, sign_language: str, variant: str | None
    ) -> TextToSignResult: ...
