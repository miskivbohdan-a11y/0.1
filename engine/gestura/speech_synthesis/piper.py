"""Offline speech synthesis with Piper voices, run by sherpa-onnx."""

from __future__ import annotations

import json
import threading
from pathlib import Path

import numpy as np
import sherpa_onnx

from ..contracts import EngineError
from .base import SynthesizedSpeech
from .phonemizer import EspeakPhonemizer, letters, to_codepoints


class PiperSynthesizer:
    def __init__(self, *, files: dict[str, Path], num_threads: int) -> None:
        voice = json.loads(files["config"].read_text("utf-8"))
        espeak_voice = voice["espeak"]["voice"]
        self._vocabulary = set(voice["phoneme_id_map"]) - {"_", "^", "$"}
        self._phonemize = (
            letters(espeak_voice)
            if voice.get("phoneme_type") == "text"
            else EspeakPhonemizer(espeak_voice)
        )
        self._lock = threading.Lock()
        self._tts = sherpa_onnx.OfflineTts(
            sherpa_onnx.OfflineTtsConfig(
                model=sherpa_onnx.OfflineTtsModelConfig(
                    vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                        model=str(files["model"]), tokens=str(files["tokens"])
                    ),
                    num_threads=num_threads,
                )
            )
        )

    def synthesize(self, text: str, *, speaker: int, speed: float) -> SynthesizedSpeech:
        codepoints, skipped = to_codepoints(self._phonemize(text), self._vocabulary)
        if not codepoints:
            raise EngineError("unpronounceable", "This voice cannot pronounce any of the text.")
        config = sherpa_onnx.GenerationConfig()
        config.phoneme_codepoints = codepoints
        config.sid = speaker
        config.speed = speed
        with self._lock:
            audio = self._tts.generate(text, config)
        return SynthesizedSpeech(
            samples=np.asarray(audio.samples, dtype=np.float32),
            sample_rate=audio.sample_rate,
            skipped_characters=skipped,
        )
