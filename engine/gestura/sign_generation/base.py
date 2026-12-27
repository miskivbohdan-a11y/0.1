"""Sign generation interface: turns a sign plan into something the desktop app can show.

Today the only output is a human recording. A future avatar provider would return an
`AvatarAnimation` built from a grammar-aware plan and approved by native signers; the desktop
app already routes by `kind` (see desktop/src/renderer/src/rendering).
"""

from __future__ import annotations

from typing import Literal, Protocol

from ..contracts import Model
from ..text_to_sign.base import SignPlan


class HumanRecording(Model):
    kind: Literal["human_recording"] = "human_recording"
    sign_language: str
    phrase_id: str
    video_path: str
    """Engine URL path. The video is streamed with the same authorisation as other calls."""
    meaning: str
    signer_credit: str
    reviewer: str
    variant: str | None
    context: str | None


class SignGenerator(Protocol):
    def generate(
        self, plan: SignPlan, *, sign_language: str, written_language: str
    ) -> HumanRecording: ...
