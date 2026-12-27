"""Loads language packs from disk. Adding a pack never requires changing application code."""

from __future__ import annotations

import json
import logging
import shutil
from dataclasses import dataclass, field
from pathlib import Path

from pydantic import ValidationError

from ..contracts import EngineError, Model, Reason
from .schema import (
    LanguagePack,
    PhraseLibraryFile,
    RecordingList,
    SignLanguagePack,
    SpokenLanguagePack,
)

log = logging.getLogger(__name__)
PACK_FILE = "pack.json"
_KINDS: dict[str, type[SpokenLanguagePack] | type[SignLanguagePack]] = {
    "spoken": SpokenLanguagePack,
    "sign": SignLanguagePack,
}


class PackProblem(Model):
    """A pack that could not be loaded. Shown to the user instead of being hidden."""

    location: str
    message: str


@dataclass(frozen=True, slots=True)
class LoadedPack[P: (SpokenLanguagePack, SignLanguagePack)]:
    pack: P
    directory: Path
    user_installed: bool


@dataclass(slots=True)
class _Contents:
    spoken: dict[str, LoadedPack[SpokenLanguagePack]] = field(default_factory=dict)
    sign: dict[str, LoadedPack[SignLanguagePack]] = field(default_factory=dict)
    problems: list[PackProblem] = field(default_factory=list)


def describe_error(error: ValidationError | json.JSONDecodeError | OSError) -> str:
    if isinstance(error, ValidationError):
        first = error.errors()[0]
        where = ".".join(str(part) for part in first["loc"])
        more = f" (and {error.error_count() - 1} more)" if error.error_count() > 1 else ""
        return f"{where + ': ' if where else ''}{first['msg']}{more}"
    if isinstance(error, json.JSONDecodeError):
        return f"not valid JSON: {error.msg} at line {error.lineno}"
    return f"could not be read: {error.strerror or error}"


def read_pack(directory: Path) -> LanguagePack:
    raw = json.loads((directory / PACK_FILE).read_text("utf-8"))
    kind = raw.get("kind") if isinstance(raw, dict) else None
    pack_type = _KINDS.get(str(kind))
    if pack_type is None:
        raise EngineError("invalid_pack", 'kind: must be "spoken" or "sign"')
    return pack_type.model_validate(raw)


def read_phrase_library(directory: Path, relative: str) -> PhraseLibraryFile:
    path = resolve_inside(directory, relative)
    return PhraseLibraryFile.model_validate_json(path.read_text("utf-8"))


def read_recording_lists(directory: Path, pack: SignLanguagePack) -> list[RecordingList]:
    lists = [
        RecordingList.model_validate_json(resolve_inside(directory, name).read_text("utf-8"))
        for name in pack.recording_lists
    ]
    if any(item.sign_language != pack.id for item in lists):
        raise EngineError("invalid_pack", "A recording list is for another language.")
    if len({item.id for item in lists}) != len(lists):
        raise EngineError("invalid_pack", "Recording list ids must be unique.")
    return lists


def resolve_inside(directory: Path, relative: str) -> Path:
    """Joins paths and refuses any result outside `directory`, including through links."""
    root = directory.resolve()
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise EngineError("invalid_path", "The path leaves the language pack folder.")
    return path


class LanguageRegistry:
    def __init__(self, bundled_dir: Path, user_dir: Path) -> None:
        self._bundled = bundled_dir
        self._user = user_dir
        self._contents = _Contents()
        self.reload()

    def reload(self) -> None:
        contents = _Contents()
        # User packs load second, so they replace a bundled pack with the same id.
        for base, user_installed in ((self._bundled, False), (self._user, True)):
            for kind in _KINDS:
                for path in sorted((base / kind).glob(f"*/{PACK_FILE}")):
                    self._load(path.parent, kind, user_installed, contents)
        self._contents = contents

    @staticmethod
    def _load(directory: Path, kind: str, user_installed: bool, contents: _Contents) -> None:
        location = f"{kind}/{directory.name}"
        try:
            pack = read_pack(directory)
            if pack.kind != kind or pack.id != directory.name:
                raise EngineError("invalid_pack", f"folder must be '{pack.kind}/{pack.id}'")
            if isinstance(pack, SignLanguagePack):
                if pack.phrase_library:
                    library = read_phrase_library(directory, pack.phrase_library)
                    if library.sign_language != pack.id:
                        raise EngineError("invalid_pack", "phrase library is for another language")
                read_recording_lists(directory, pack)
                contents.sign[pack.id] = LoadedPack(pack, directory, user_installed)
            else:
                contents.spoken[pack.id] = LoadedPack(pack, directory, user_installed)
        except EngineError as error:
            contents.problems.append(PackProblem(location=location, message=error.message))
        except (ValidationError, json.JSONDecodeError, OSError) as error:
            contents.problems.append(PackProblem(location=location, message=describe_error(error)))

    # --- Queries ---------------------------------------------------------------------------

    @property
    def problems(self) -> list[PackProblem]:
        return self._contents.problems

    def all_spoken(self) -> list[LoadedPack[SpokenLanguagePack]]:
        return sorted(self._contents.spoken.values(), key=lambda p: p.pack.priority)

    def all_sign(self) -> list[LoadedPack[SignLanguagePack]]:
        return sorted(self._contents.sign.values(), key=lambda p: p.pack.priority)

    def has_spoken(self, language: str) -> bool:
        return language in self._contents.spoken

    def has_sign(self, language: str) -> bool:
        return language in self._contents.sign

    def spoken(self, language: str) -> SpokenLanguagePack:
        if language not in self._contents.spoken:
            raise EngineError(Reason.UNKNOWN_LANGUAGE, f"No spoken language '{language}'.", 404)
        return self._contents.spoken[language].pack

    def loaded_sign(self, language: str) -> LoadedPack[SignLanguagePack]:
        if language not in self._contents.sign:
            raise EngineError(Reason.UNKNOWN_LANGUAGE, f"No sign language '{language}'.", 404)
        return self._contents.sign[language]

    def sign(self, language: str) -> SignLanguagePack:
        return self.loaded_sign(language).pack

    def recording_lists(self, language: str) -> list[RecordingList]:
        loaded = self.loaded_sign(language)
        return read_recording_lists(loaded.directory, loaded.pack)

    # --- Installing user packs -------------------------------------------------------------

    def import_pack(self, source: Path) -> LanguagePack:
        """Validates a folder and copies only the files its pack.json refers to."""
        try:
            pack = read_pack(source)
            files = [PACK_FILE]
            if pack.dictionary:
                files.append(pack.dictionary.path)
            if isinstance(pack, SignLanguagePack):
                read_recording_lists(source, pack)
                files.extend(pack.recording_lists)
            if isinstance(pack, SignLanguagePack) and pack.phrase_library:
                library = read_phrase_library(source, pack.phrase_library)
                if library.sign_language != pack.id:
                    raise EngineError("invalid_pack", "The phrase library is for another language.")
                files.append(pack.phrase_library)
                folder = Path(pack.phrase_library).parent
                files.extend((folder / phrase.video).as_posix() for phrase in library.phrases)
        except (ValidationError, json.JSONDecodeError, OSError) as error:
            raise EngineError("invalid_pack", describe_error(error)) from error

        missing = [name for name in files if not resolve_inside(source, name).is_file()]
        if missing:
            raise EngineError("invalid_pack", f"Missing files: {', '.join(missing[:5])}")

        target = self._user / pack.kind / pack.id
        staging = self._user / f".{pack.kind}-{pack.id}.staging"
        shutil.rmtree(staging, ignore_errors=True)
        try:
            for name in dict.fromkeys(files):
                destination = staging / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(resolve_inside(source, name), destination)
            shutil.rmtree(target, ignore_errors=True)
            target.parent.mkdir(parents=True, exist_ok=True)
            staging.rename(target)
        finally:
            shutil.rmtree(staging, ignore_errors=True)
        self.reload()
        return pack

    def remove_user_pack(self, kind: str, language: str) -> None:
        packs = self._contents.spoken if kind == "spoken" else self._contents.sign
        loaded = packs.get(language)
        if loaded is None or not loaded.user_installed:
            raise EngineError("not_removable", "Only language packs you added can be removed.", 409)
        shutil.rmtree(loaded.directory)
        self.reload()
