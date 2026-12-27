"""Plays one whole recorded phrase. It never cuts, joins or re-times recordings."""

from __future__ import annotations

from ..text_to_sign.base import SignPlan
from ..text_to_sign.phrase_library import PhraseLibrary
from .base import HumanRecording

PROVIDER_ID = "phrase-video"


class PhraseVideoGenerator:
    def __init__(self, library: PhraseLibrary) -> None:
        self._library = library

    def generate(
        self, plan: SignPlan, *, sign_language: str, written_language: str
    ) -> HumanRecording:
        phrase, _ = self._library.playable(sign_language, plan.phrase_id)
        meanings = phrase.meanings.get(written_language) or next(
            m for m in phrase.meanings.values() if m
        )
        return HumanRecording(
            sign_language=sign_language,
            phrase_id=phrase.id,
            video_path=f"/v1/sign/{sign_language}/phrases/{phrase.id}/video",
            meaning=meanings[0],
            signer_credit=phrase.signer.credit,
            reviewer=phrase.review.reviewer or "",
            variant=phrase.variant,
            context=phrase.context,
        )
