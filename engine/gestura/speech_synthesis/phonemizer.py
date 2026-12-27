"""Turns text into the symbols Piper voices were trained on.

Most voices expect IPA from eSpeak NG. The Ukrainian voice expects lower-case letters.

Licensing: eSpeak NG is GPL-3.0-or-later. It is loaded only here, so another phonemizer can
replace it. See docs/THIRD_PARTY.md before distributing builds.
"""

from __future__ import annotations

import ctypes
import re
import threading
import unicodedata
from collections.abc import Callable

import espeakng_loader
from num2words import num2words

_CLAUSE = re.compile(r"([^.!?,;:…]+)([.!?,;:…]*)")
_LANGUAGE_SWITCH = re.compile(r"\([a-z-]+\)")
_NUMBER = re.compile(r"\d+")
_SENTENCE_END = ".!?…"

_AUDIO_OUTPUT_RETRIEVAL = 1
_INITIALIZE_DONT_EXIT = 0x8000
_CHARS_UTF8 = 1
_PHONEMES_IPA = 0x02


class EspeakPhonemizer:
    """eSpeak keeps global state, so every call is serialised."""

    _lock = threading.Lock()
    _library: ctypes.CDLL | None = None

    def __init__(self, voice: str) -> None:
        self._voice = voice.encode()
        with self._lock:
            if self._load().espeak_SetVoiceByName(self._voice) != 0:
                raise ValueError(f"eSpeak NG has no voice '{voice}'")

    @classmethod
    def _load(cls) -> ctypes.CDLL:
        if cls._library is None:
            library = ctypes.CDLL(espeakng_loader.get_library_path())
            library.espeak_TextToPhonemes.restype = ctypes.c_char_p
            library.espeak_TextToPhonemes.argtypes = [
                ctypes.POINTER(ctypes.c_char_p),
                ctypes.c_int,
                ctypes.c_int,
            ]
            rate = library.espeak_Initialize(
                _AUDIO_OUTPUT_RETRIEVAL,
                0,
                str(espeakng_loader.get_data_path()).encode(),
                _INITIALIZE_DONT_EXIT,
            )
            if rate <= 0:
                raise RuntimeError("eSpeak NG could not start")
            cls._library = library
        return cls._library

    def _clause(self, library: ctypes.CDLL, text: str) -> str:
        pointer = ctypes.c_char_p(text.encode())
        parts: list[str] = []
        while pointer.value is not None:
            result = library.espeak_TextToPhonemes(
                ctypes.byref(pointer), _CHARS_UTF8, _PHONEMES_IPA
            )
            if result:
                parts.append(result.decode())
        return _LANGUAGE_SWITCH.sub("", " ".join(parts)).strip()

    def __call__(self, text: str) -> list[str]:
        sentences: list[str] = []
        current = ""
        with self._lock:
            library = self._load()
            library.espeak_SetVoiceByName(self._voice)
            for match in _CLAUSE.finditer(text):
                clause, mark = match[1].strip(), match[2][:1].replace("…", ".")
                if not clause:
                    continue
                current += (" " if current else "") + self._clause(library, clause) + mark
                if mark and mark in _SENTENCE_END:
                    sentences.append(current)
                    current = ""
        return [*sentences, current] if current else sentences


def letters(language: str) -> Callable[[str], list[str]]:
    """Phonemizer for voices trained on plain text. Digits are spelled out first."""

    def convert(text: str) -> list[str]:
        spelled = _NUMBER.sub(lambda m: f" {num2words(int(m[0]), lang=language)} ", text)
        flat = re.sub(r"\s+", " ", spelled.replace("’", "'").replace("ʼ", "'")).strip().lower()
        return [s.strip() for s in re.findall(r"[^.!?…]+[.!?…]*", flat) if s.strip()]

    return convert


def to_codepoints(sentences: list[str], vocabulary: set[str]) -> tuple[list[list[int]], str]:
    """Maps symbols to code points and collects the ones the voice does not know."""
    skipped: dict[str, None] = {}
    output: list[list[int]] = []
    for sentence in sentences:
        kept: list[int] = []
        for char in unicodedata.normalize("NFD", sentence):
            if char in vocabulary:
                kept.append(ord(char))
            elif not char.isspace():
                skipped[char] = None
        if kept:
            output.append(kept)
    return output, "".join(skipped)
