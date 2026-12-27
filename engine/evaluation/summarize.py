"""Summarises results of evaluate_speech.py and can write them into the language packs.

uv run python evaluation/summarize.py results/*.jsonl
uv run python evaluation/summarize.py results/*.jsonl --packs ../language-packs --date 2026-01-31
"""

from __future__ import annotations

import argparse
import json
import random
from collections import defaultdict
from pathlib import Path
from typing import Any

Row = dict[str, Any]
NAMES = {
    "parakeet-tdt-0.6b-v3": "Parakeet TDT 0.6B v3",
    "whisper-small": "Whisper small",
    "whisper-base": "Whisper base",
}


def wer(rows: list[Row]) -> float:
    return 100 * sum(r["word_errors"] for r in rows) / sum(r["words"] for r in rows)


def interval(rows: list[Row]) -> tuple[float, float]:
    """95% bootstrap interval over sentences."""
    generator = random.Random(1)
    values = sorted(wer(generator.choices(rows, k=len(rows))) for _ in range(1000))
    return values[25], values[974]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("results", type=Path, nargs="+")
    parser.add_argument("--packs", type=Path)
    parser.add_argument("--date", help="Date of the measurement, needed with --packs")
    arguments = parser.parse_args()

    groups: dict[tuple[str, str, str], list[Row]] = defaultdict(list)
    for path in arguments.results:
        for line in path.read_text("utf-8").splitlines():
            row = json.loads(line)
            condition = "clean" if row["snr"] is None else f"noise, SNR {row['snr']:g} dB"
            groups[(row["language"], row["model"], condition)].append(row)

    evaluations: dict[str, list[Row]] = defaultdict(list)
    print("| Language | Model | Audio | Clips | WER | 95% interval | CER |\n" + "|---" * 7 + "|")
    for (language, model, condition), rows in sorted(groups.items()):
        low, high = interval(rows)
        characters = sum(r["characters"] for r in rows)
        cer = 100 * sum(r["cer"] * r["characters"] for r in rows) / characters
        print(
            f"| {language} | {NAMES.get(model, model)} | {condition} | {len(rows)} "
            f"| {wer(rows):.1f}% | {low:.1f}–{high:.1f}% | {cer:.1f}% |"
        )
        evaluations[language].append(
            {
                "capability": "speech_recognition",
                "metric": "wer",
                "value": round(wer(rows), 1),
                "unit": "%",
                "dataset": "FLEURS (dev)",
                "samples": len(rows),
                "model": NAMES.get(model, model),
                "date": arguments.date,
                "conditions": (
                    "Read sentences, clear recording."
                    if condition == "clean"
                    else f"Read sentences with added {condition}."
                ),
            }
        )

    print("\n| Ask below | Good sentences asked about | Bad sentences asked about |\n|---|---|---|")
    scored = [r for rows in groups.values() for r in rows if r["confidence"] is not None]
    good = [r["confidence"] for r in scored if r["word_errors"] / r["words"] <= 0.1]
    bad = [r["confidence"] for r in scored if r["word_errors"] / r["words"] > 0.3]
    for threshold in (0.8, 0.85, 0.9, 0.92, 0.95):
        asked = [100 * sum(c < threshold for c in group) / len(group) for group in (good, bad)]
        print(f"| {threshold} | {asked[0]:.1f}% of {len(good)} | {asked[1]:.1f}% of {len(bad)} |")

    if arguments.packs:
        if not arguments.date:
            parser.error("--packs needs --date")
        for language, entries in evaluations.items():
            path = arguments.packs / "spoken" / language / "pack.json"
            pack = json.loads(path.read_text("utf-8"))
            others = [e for e in pack["evaluations"] if e["dataset"] != "FLEURS (dev)"]
            pack["evaluations"] = others + entries
            path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", "utf-8")


if __name__ == "__main__":
    main()
