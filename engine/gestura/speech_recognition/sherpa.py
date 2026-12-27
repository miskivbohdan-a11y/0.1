"""Offline recognition with sherpa-onnx (Whisper and NVIDIA Parakeet models)."""

from __future__ import annotations

import threading
from pathlib import Path

import numpy as np
import sherpa_onnx

from .base import SAMPLE_RATE, Audio, RawTranscript


class SherpaRecognizer:
    def __init__(
        self,
        *,
        model_id: str,
        family: str,
        files: dict[str, Path],
        language: str,
        num_threads: int,
    ) -> None:
        self._model_id = model_id
        self._lock = threading.Lock()
        paths = {role: str(path) for role, path in files.items()}
        if family == "whisper":
            self._recognizer = sherpa_onnx.OfflineRecognizer.from_whisper(
                encoder=paths["encoder"],
                decoder=paths["decoder"],
                tokens=paths["tokens"],
                language=language,
                num_threads=num_threads,
            )
        elif family == "parakeet":
            # Parakeet v3 picks the language itself; it has no language parameter.
            self._recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
                encoder=paths["encoder"],
                decoder=paths["decoder"],
                joiner=paths["joiner"],
                tokens=paths["tokens"],
                model_type="nemo_transducer",
                num_threads=num_threads,
            )
        else:
            raise ValueError(f"unsupported recogniser family '{family}'")

    @property
    def model_id(self) -> str:
        return self._model_id

    def transcribe(self, audio: Audio) -> RawTranscript:
        with self._lock:
            stream = self._recognizer.create_stream()
            stream.accept_waveform(SAMPLE_RATE, audio)
            self._recognizer.decode_stream(stream)
            result = stream.result
        log_probs = np.asarray(result.ys_log_probs, dtype=np.float64)
        confidence = float(np.exp(log_probs).mean()) if log_probs.size else None
        return RawTranscript(text=result.text, confidence=confidence, model_id=self._model_id)


class WhisperLanguageIdentifier:
    def __init__(self, *, files: dict[str, Path], num_threads: int) -> None:
        self._lock = threading.Lock()
        self._identifier = sherpa_onnx.SpokenLanguageIdentification(
            sherpa_onnx.SpokenLanguageIdentificationConfig(
                whisper=sherpa_onnx.SpokenLanguageIdentificationWhisperConfig(
                    encoder=str(files["encoder"]), decoder=str(files["decoder"])
                ),
                num_threads=num_threads,
            )
        )

    def identify(self, audio: Audio) -> str:
        with self._lock:
            stream = self._identifier.create_stream()
            stream.accept_waveform(SAMPLE_RATE, audio)
            return str(self._identifier.compute(stream))
