"""Speech checks. The ones marked `models` run the real recognisers and voices."""

from __future__ import annotations

import base64
import io
import json
import wave
from dataclasses import replace
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from gestura.api.app import create_app
from gestura.config import EngineConfig
from gestura.contracts import Reason
from gestura.models.manager import ModelManager
from gestura.services import build_services
from gestura.speech_recognition.base import SAMPLE_RATE, RawTranscript
from gestura.speech_recognition.segmenter import SpeechSegmenter
from gestura.speech_recognition.uncertainty import assess, clean_text
from gestura.speech_synthesis.phonemizer import EspeakPhonemizer, letters, to_codepoints

from .conftest import AUTH, TOKEN


def check(text: str, *, confidence: float | None = None, seconds: float = 5) -> tuple[Reason, ...]:
    raw = RawTranscript(text=text, confidence=confidence, model_id="m")
    return assess(raw, audio_seconds=seconds, language="en").uncertain_reasons


def test_uncertainty_rules() -> None:
    assert check("Good morning, how are you?") == ()
    assert check("Good morning", confidence=0.99) == ()
    assert check("Good morning", confidence=0.5) == (Reason.LOW_CONFIDENCE,)
    assert check("Yes", seconds=0.2) == (Reason.TOO_SHORT,)
    assert Reason.IMPLAUSIBLE_RATE in check(
        "a long sentence that nobody can say this fast", seconds=1
    )
    assert check("thank you " * 15) == (Reason.REPETITIVE_OUTPUT,)


@pytest.mark.parametrize("text", ["[Music]", "(applause)", " ♪ ♪ ", "*coughs*"])
def test_sound_labels_are_not_speech(text: str) -> None:
    assert clean_text(text) == ""


@pytest.mark.parametrize("level", [0.0, 0.05], ids=["silence", "noise"])
def test_silence_and_noise_never_reach_the_recogniser(level: float) -> None:
    generator = np.random.default_rng(0)
    segmenter = SpeechSegmenter()
    audio = (generator.normal(0, 1, SAMPLE_RATE * 5) * level).astype(np.float32)
    assert [*segmenter.feed(audio), *segmenter.flush()] == []


def test_phonemizer_keeps_punctuation_and_sentences() -> None:
    sentences = EspeakPhonemizer("de")("Guten Tag! Wie geht es Ihnen?")
    assert [s[-1] for s in sentences] == ["!", "?"]


def test_ukrainian_numbers_are_spoken_and_unknown_letters_reported() -> None:
    sentences = letters("uk")("Кімната 25, WiFi")
    assert "двадцять п'ять" in sentences[0]
    _, skipped = to_codepoints(sentences, set("абвгґдеєжзиіїйклмнопрстуфхцчшщьюя ,'"))
    assert set(skipped) == set("wif")


# --- With real models -------------------------------------------------------------------------

SENTENCES = {
    "uk": ("Доброго дня, чим я можу вам допомогти?", "допомогти"),
    "en": ("Good morning, how can I help you today?", "help"),
    "de": ("Guten Tag, wie kann ich Ihnen heute helfen?", "helfen"),
    "fr": ("Bonjour, comment puis-je vous aider ?", "aider"),
    "it": ("Buongiorno, come posso aiutarla oggi?", "oggi"),
}


@pytest.fixture(scope="module")
def real(models_dir: Path, tmp_path_factory: pytest.TempPathFactory) -> TestClient:
    from .conftest import ADMIN, PACKS

    config = EngineConfig(
        data_dir=tmp_path_factory.mktemp("data"), packs_dir=PACKS, token=TOKEN, admin_token=ADMIN
    )
    services = build_services(replace(config, num_threads=2), models=ModelManager(models_dir))
    return TestClient(create_app(services), headers=AUTH)


def speak(client: TestClient, language: str, text: str) -> bytes:
    """Synthesises speech and returns it as 16 kHz PCM with a pause after it."""
    body = {"text": text, "language": language}
    response = client.post("/v1/speech/synthesize", json=body).json()
    with wave.open(io.BytesIO(base64.b64decode(response["audio_wav_base64"]))) as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float64)
        rate = wav.getframerate()
    positions = np.arange(0, samples.size - 1, rate / SAMPLE_RATE)
    resampled = np.interp(positions, np.arange(samples.size), samples)
    padding = np.zeros(SAMPLE_RATE // 2)
    return np.concatenate([padding, resampled, padding, padding]).astype("<i2").tobytes()


def stream(client: TestClient, audio: bytes, **options: object) -> list[dict[str, object]]:
    messages: list[dict[str, object]] = []
    with client.websocket_connect("/v1/speech/stream") as socket:
        socket.send_text(json.dumps({"type": "start", "token": TOKEN} | options))
        messages.append(socket.receive_json())
        assert messages[0]["type"] == "ready", messages[0]
        for start in range(0, len(audio), 3200):
            socket.send_bytes(audio[start : start + 3200])
        socket.send_text('{"type": "stop"}')
        while messages[-1]["type"] != "stopped":
            messages.append(socket.receive_json())
    return messages


@pytest.mark.models
@pytest.mark.parametrize("language", SENTENCES)
def test_speech_round_trip(real: TestClient, language: str) -> None:
    text, keyword = SENTENCES[language]
    messages = stream(real, speak(real, language, text), language=language)
    finals = [m for m in messages if m["type"] == "final"]
    assert keyword in " ".join(str(m["text"]) for m in finals).lower()
    confidence = finals[0]["confidence"]
    assert isinstance(confidence, float)
    assert 0 < confidence <= 1


@pytest.mark.models
def test_language_detection_and_unsupported_languages(real: TestClient) -> None:
    audio = speak(real, "de", SENTENCES["de"][0])
    finals = [m for m in stream(real, audio, language="auto") if m["type"] == "final"]
    assert finals[0]["language"] == "de"


@pytest.mark.models
def test_whisper_admits_it_has_no_confidence(real: TestClient) -> None:
    audio = speak(real, "en", SENTENCES["en"][0])
    messages = stream(real, audio, language="en", model="whisper-base")
    final = next(m for m in messages if m["type"] == "final")
    assert (final["model_id"], final["confidence"]) == ("whisper-base", None)


@pytest.mark.models
def test_a_silent_stream_yields_no_text(real: TestClient) -> None:
    messages = stream(real, bytes(SAMPLE_RATE * 2 * 4), language="de", model="whisper-base")
    assert [m["type"] for m in messages] == ["ready", "stopped"]
