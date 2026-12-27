"""Measures word and character error rate on FLEURS, a set of read sentences by human speakers.

    uv run python -m evaluation.evaluate_speech --model parakeet-tdt-0.6b-v3 --language uk \
        --models-dir DIR --fleurs-dir DIR --limit 100 --output results.jsonl

Each output line holds one utterance, so results can be re-analysed. `--snr` adds white noise at
the given signal-to-noise ratio in dB, which shows whether confidence falls when errors rise.
Fetch the data with `python -m evaluation.fetch_fleurs`.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import time
import unicodedata
import wave
from pathlib import Path

import jiwer
import numpy as np

from gestura.models.manager import ModelManager
from gestura.speech_recognition.base import SAMPLE_RATE, Audio
from gestura.speech_recognition.sherpa import SherpaRecognizer
from gestura.speech_recognition.uncertainty import clean_text

FLEURS = {"uk": "uk_ua", "en": "en_us", "de": "de_de", "fr": "fr_fr", "it": "it_it"}


def normalize(text: str) -> str:
    """Lower case without punctuation. Numbers are left as written, which counts against us."""
    text = unicodedata.normalize("NFKC", text).lower()
    text = re.sub(r"[’ʼ`´]", "'", text)
    text = re.sub(r"\s+", " ", re.sub(r"[^\w\s']|_", " ", text))
    return text.strip()


def read_wav(path: Path) -> Audio:
    import io
    import struct

    raw = path.read_bytes()
    # FLEURS files are mono 16 kHz, stored as 32-bit float or 16-bit PCM.
    fmt = raw.index(b"fmt ")
    code, channels, rate = struct.unpack_from("<HHI", raw, fmt + 8)
    if (channels, rate) != (1, SAMPLE_RATE):
        raise ValueError(f"unexpected format in {path.name}")
    if code == 3:
        start = raw.index(b"data") + 8
        return np.frombuffer(raw[start : start + (len(raw) - start) // 4 * 4], dtype="<f4").copy()
    with wave.open(io.BytesIO(raw)) as wav:
        pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
    return pcm.astype(np.float32) / np.float32(32768)


def add_noise(audio: Audio, snr_db: float, generator: np.random.Generator) -> Audio:
    power = float(np.mean(audio**2)) / 10 ** (snr_db / 10)
    noise = generator.normal(0, np.sqrt(power), audio.size)
    return np.clip(audio + noise, -1, 1).astype(np.float32)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True)
    parser.add_argument("--language", required=True, choices=FLEURS)
    parser.add_argument("--models-dir", type=Path, required=True)
    parser.add_argument("--fleurs-dir", type=Path, required=True)
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument("--snr", type=float, default=None)
    parser.add_argument("--threads", type=int, default=1)
    parser.add_argument("--output", type=Path, required=True)
    options = parser.parse_args()

    manager = ModelManager(options.models_dir)
    recognizer = SherpaRecognizer(
        model_id=options.model,
        family=manager.entry(options.model).family,
        files=manager.files(options.model),
        language=options.language,
        num_threads=options.threads,
    )
    folder = options.fleurs_dir / FLEURS[options.language]
    with (folder / "dev.tsv").open(encoding="utf-8") as table:
        rows = [
            r for r in csv.reader(table, delimiter="\t", quoting=csv.QUOTE_NONE)
            if (folder / r[1]).is_file()
        ]  # fmt: skip
    # Evenly spaced rather than the first N: neighbouring rows repeat the same sentence.
    count = min(options.limit, len(rows))
    rows = [rows[i * len(rows) // count] for i in range(count)]

    generator = np.random.default_rng(0)
    with options.output.open("w", encoding="utf-8") as output:
        for row in rows:
            audio = read_wav(folder / row[1])
            if options.snr is not None:
                audio = add_noise(audio, options.snr, generator)
            started = time.perf_counter()
            raw = recognizer.transcribe(audio)
            seconds = time.perf_counter() - started
            reference, hypothesis = normalize(row[2]), normalize(clean_text(raw.text))
            words = jiwer.process_words(reference, hypothesis)
            errors = words.substitutions + words.deletions + words.insertions
            result = {
                "model": options.model,
                "language": options.language,
                "snr": options.snr,
                "word_errors": errors,
                "words": len(reference.split()),
                "cer": jiwer.cer(reference, hypothesis),
                "characters": len(reference),
                "confidence": raw.confidence,
                "audio_seconds": audio.size / SAMPLE_RATE,
                "decode_seconds": seconds,
                "reference": reference,
                "hypothesis": hypothesis,
            }
            output.write(json.dumps(result, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
