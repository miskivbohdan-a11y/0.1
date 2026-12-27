"""Whole-message lookup in a library of human-recorded, native-signer-approved phrases."""

from __future__ import annotations

import difflib
import re
import shutil
import threading
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from ..contracts import EngineError, Model, OutcomeStatus, Reason
from ..languages.registry import LanguageRegistry, read_phrase_library, resolve_inside
from ..languages.schema import VIDEO_SUFFIXES, Phrase, PhraseLibraryFile, ReviewStatus
from .base import PhraseSuggestion, SignPlan, TextToSignResult

PROVIDER_ID = "phrase-library"
SUGGESTION_THRESHOLD = 0.6
MAX_SUGGESTIONS = 4
MAX_VIDEO_BYTES = 200 * 1024 * 1024
_LIBRARY = "phrases.json"


class PhraseView(Model):
    phrase: Phrase
    user_added: bool
    playable: bool


@dataclass(frozen=True, slots=True)
class _Entry:
    phrase: Phrase
    video: Path
    user_added: bool

    @property
    def playable(self) -> bool:
        return self.phrase.review.status is ReviewStatus.APPROVED and self.video.is_file()


def normalize(text: str) -> str:
    """Ignores case, punctuation and spacing. Never drops or reorders words."""
    folded = unicodedata.normalize("NFKC", text).casefold()
    folded = re.sub(r"[’ʼ`´]", "'", folded)
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s']", " ", folded)).strip()


class PhraseLibrary:
    def __init__(self, registry: LanguageRegistry, user_dir: Path) -> None:
        self._registry = registry
        self._user_dir = user_dir
        self._lock = threading.Lock()

    # --- Reading ---------------------------------------------------------------------------

    def _user_library(self, sign_language: str) -> PhraseLibraryFile:
        path = self._user_dir / sign_language / _LIBRARY
        if not path.is_file():
            return PhraseLibraryFile(schema_version=1, sign_language=sign_language)
        return PhraseLibraryFile.model_validate_json(path.read_text("utf-8"))

    def _entries(self, sign_language: str) -> dict[str, _Entry]:
        loaded = self._registry.loaded_sign(sign_language)
        entries: dict[str, _Entry] = {}
        if loaded.pack.phrase_library:
            folder = Path(loaded.pack.phrase_library).parent
            library = read_phrase_library(loaded.directory, loaded.pack.phrase_library)
            for phrase in library.phrases:
                video = resolve_inside(loaded.directory, (folder / phrase.video).as_posix())
                entries[phrase.id] = _Entry(phrase, video, user_added=False)
        folder = self._user_dir / sign_language
        for phrase in self._user_library(sign_language).phrases:
            entries[phrase.id] = _Entry(phrase, resolve_inside(folder, phrase.video), True)
        return entries

    def list(self, sign_language: str) -> list[PhraseView]:
        return [
            PhraseView(phrase=e.phrase, user_added=e.user_added, playable=e.playable)
            for e in self._entries(sign_language).values()
        ]

    def playable_count(self, sign_language: str) -> int:
        return sum(e.playable for e in self._entries(sign_language).values())

    def playable(self, sign_language: str, phrase_id: str) -> tuple[Phrase, Path]:
        entry = self._entries(sign_language).get(phrase_id)
        if entry is None or not entry.playable:
            raise EngineError("phrase_not_playable", "No approved recording with this id.", 404)
        return entry.phrase, entry.video

    # --- Translation -----------------------------------------------------------------------

    def translate(
        self, text: str, *, written_language: str, sign_language: str, variant: str | None
    ) -> TextToSignResult:
        wanted = normalize(text)
        if not wanted:
            return TextToSignResult(OutcomeStatus.UNAVAILABLE, reason=Reason.EMPTY_INPUT)
        entries = [
            e
            for e in self._entries(sign_language).values()
            if e.playable and (variant is None or e.phrase.variant in (None, variant))
        ]
        if not entries:
            return TextToSignResult(OutcomeStatus.UNAVAILABLE, reason=Reason.NO_RECORDINGS)

        # A recording of the chosen regional variant beats a general one.
        entries.sort(key=lambda e: e.phrase.variant is None)
        scored: list[PhraseSuggestion] = []
        for entry in entries:
            best: PhraseSuggestion | None = None
            for meaning in entry.phrase.meanings.get(written_language, []):
                candidate = normalize(meaning)
                if candidate == wanted:
                    return TextToSignResult(OutcomeStatus.OK, plan=SignPlan(entry.phrase.id))
                score = difflib.SequenceMatcher(None, wanted, candidate).ratio()
                if best is None or score > best.similarity:
                    best = PhraseSuggestion(entry.phrase.id, meaning, round(score, 3))
            if best and best.similarity >= SUGGESTION_THRESHOLD:
                scored.append(best)

        # Similar wording can mean the opposite ("I can" / "I can't"), so a person must choose.
        scored.sort(key=lambda s: s.similarity, reverse=True)
        if scored:
            return TextToSignResult(
                OutcomeStatus.UNCERTAIN,
                reason=Reason.SIMILAR_PHRASES_ONLY,
                suggestions=tuple(scored[:MAX_SUGGESTIONS]),
            )
        return TextToSignResult(OutcomeStatus.UNAVAILABLE, reason=Reason.NO_PHRASE_MATCH)

    # --- User recordings -------------------------------------------------------------------

    def add(self, sign_language: str, phrase: Phrase, source: Path) -> PhraseView:
        self._registry.sign(sign_language)
        if source.suffix.lower() not in VIDEO_SUFFIXES or not source.is_file():
            raise EngineError("invalid_video", "Choose an .mp4 or .webm video file.")
        if source.stat().st_size > MAX_VIDEO_BYTES:
            raise EngineError("invalid_video", "The video is larger than 200 MB.")
        with self._lock:
            if phrase.id in self._entries(sign_language):
                raise EngineError("duplicate_phrase", f"'{phrase.id}' already exists.", 409)
            folder = self._user_dir / sign_language
            folder.mkdir(parents=True, exist_ok=True)
            stored = phrase.model_copy(update={"video": phrase.id + source.suffix.lower()})
            shutil.copyfile(source, folder / stored.video)
            library = self._user_library(sign_language)
            self._save(library.model_copy(update={"phrases": [*library.phrases, stored]}))
        entry = _Entry(stored, folder / stored.video, True)
        return PhraseView(phrase=stored, user_added=True, playable=entry.playable)

    def remove(self, sign_language: str, phrase_id: str) -> None:
        with self._lock:
            library = self._user_library(sign_language)
            kept = [p for p in library.phrases if p.id != phrase_id]
            if len(kept) == len(library.phrases):
                raise EngineError("not_removable", "Only recordings you added can be removed.", 409)
            removed = next(p for p in library.phrases if p.id == phrase_id)
            self._save(library.model_copy(update={"phrases": kept}))
            resolve_inside(self._user_dir / sign_language, removed.video).unlink(missing_ok=True)

    def _save(self, library: PhraseLibraryFile) -> None:
        path = self._user_dir / library.sign_language / _LIBRARY
        temporary = path.with_suffix(".tmp")
        temporary.write_text(library.model_dump_json(indent=2, by_alias=True), "utf-8")
        temporary.replace(path)
