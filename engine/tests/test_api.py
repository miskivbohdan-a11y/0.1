"""HTTP and WebSocket behaviour, including permissions and failure cases."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from gestura.api.app import create_app
from gestura.services import Services

from .conftest import ADMIN_AUTH, AUTH, PACKS, TOKEN, make_phrase
from .test_sign_activity import frames


def test_every_route_needs_a_token(services: Services) -> None:
    app = create_app(services)
    anonymous = TestClient(app)
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            url = path.format(model_id="x", language="bfi", phrase_id="x", kind="sign", job_id="x")
            response = anonymous.request(method.upper(), url)
            assert response.status_code in (401, 403), f"{method} {path}"
            checked += 1
    assert checked >= 15


def test_wrong_token_is_refused(services: Services) -> None:
    client = TestClient(create_app(services), headers={"authorization": "Bearer wrong"})
    assert client.get("/v1/health").status_code == 401


def test_renderer_token_cannot_use_file_paths(client: TestClient, tmp_path: Path) -> None:
    assert client.post("/v1/packs/import", json={"path": str(tmp_path)}).status_code == 403
    body = {"phrase": make_phrase(), "video_path": "/etc/hostname"}
    assert client.post("/v1/sign/bfi/phrases", json=body).status_code == 403


def test_other_websites_get_no_cors_access(client: TestClient) -> None:
    evil = client.get("/v1/health", headers=AUTH | {"origin": "https://evil.example"})
    assert "access-control-allow-origin" not in evil.headers
    own = client.get("/v1/health", headers=AUTH | {"origin": "app://gestura"})
    assert own.headers["access-control-allow-origin"] == "app://gestura"


def test_languages_lists_both_registries(client: TestClient) -> None:
    body = client.get("/v1/languages").json()
    assert (len(body["spoken"]), len(body["sign"]), body["problems"]) == (6, 8, [])
    assert [p["id"] for p in body["sign"]][:3] == ["ukl", "gsg", "ils"]
    assert [p["id"] for p in body["spoken"]][:3] == ["uk", "de", "en"]
    usl = next(p for p in body["sign"] if p["id"] == "ukl")
    assert usl["capabilities"]["sign_recognition"]["readiness"] == "no_provider"


def test_errors_do_not_echo_private_text(client: TestClient) -> None:
    body = {"text": "my secret diagnosis", "language": "en", "speed": 99}
    response = client.post("/v1/speech/synthesize", json=body)
    assert response.status_code == 422
    assert "secret" not in response.text


def test_missing_voice_is_reported(client: TestClient) -> None:
    response = client.post("/v1/speech/synthesize", json={"text": "Привіт", "language": "uk"})
    assert (response.status_code, response.json()["code"]) == (409, "model_not_installed")


def test_unknown_language_is_reported(client: TestClient) -> None:
    response = client.get("/v1/route", params={"mode": "captions", "spoken": "xx"})
    assert (response.status_code, response.json()["code"]) == (404, "unknown_language")


def test_phrase_life_cycle(client: TestClient, tmp_path: Path) -> None:
    video = tmp_path / "clip.webm"
    video.write_bytes(b"video bytes")
    body = {"phrase": make_phrase(), "video_path": str(video)}
    added = client.post("/v1/sign/bfi/phrases", json=body, headers=ADMIN_AUTH)
    assert added.status_code == 201
    assert added.json()["playable"]

    request = {
        "text": "where is the station",
        "written_language": "en",
        "sign_language": "bfi",
        "source_confirmed": True,
    }
    output = client.post("/v1/translate/text-to-sign", json=request).json()["output"]
    clip = client.get(output["video_path"])
    assert (clip.content, clip.headers["content-type"]) == (b"video bytes", "video/webm")

    duplicate = client.post("/v1/sign/bfi/phrases", json=body, headers=ADMIN_AUTH)
    assert duplicate.status_code == 409
    assert client.delete("/v1/sign/bfi/phrases/test-card").status_code == 204
    assert client.get(output["video_path"]).status_code == 404


def test_importing_a_bad_folder_is_explained(client: TestClient, tmp_path: Path) -> None:
    response = client.post("/v1/packs/import", json={"path": str(tmp_path)}, headers=ADMIN_AUTH)
    assert (response.status_code, response.json()["code"]) == (400, "invalid_pack")


def test_importing_a_pack_over_the_api(client: TestClient) -> None:
    path = str(PACKS / "sign/bfi")
    response = client.post("/v1/packs/import", json={"path": path}, headers=ADMIN_AUTH)
    assert response.json() == {"kind": "sign", "id": "bfi", "name": "British Sign Language"}
    assert client.delete("/v1/packs/sign/bfi").status_code == 204
    assert client.delete("/v1/packs/sign/bfi").status_code == 409


# --- WebSockets -------------------------------------------------------------------------------

SPEECH = {"type": "start", "token": TOKEN, "language": "uk"}
SIGN = {
    "type": "start", "token": TOKEN, "sign_language": "ukl", "written_language": "uk",
    "layout_version": 1,
}  # fmt: skip


@pytest.mark.parametrize("path", ["/v1/speech/stream", "/v1/sign/stream"])
def test_streams_need_a_token(client: TestClient, path: str) -> None:
    start = (SPEECH if "speech" in path else SIGN) | {"token": "wrong"}
    with client.websocket_connect(path) as socket:
        socket.send_text(json.dumps(start))
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4401


def test_streams_refuse_other_origins(client: TestClient) -> None:
    headers = {"origin": "https://evil.example"}
    with client.websocket_connect("/v1/speech/stream", headers=headers) as socket:
        socket.send_text(json.dumps(SPEECH))
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4401


@pytest.mark.parametrize("language", ["uk", "auto"])
def test_speech_without_a_model_is_explained(client: TestClient, language: str) -> None:
    with client.websocket_connect("/v1/speech/stream") as socket:
        socket.send_text(json.dumps(SPEECH | {"language": language}))
        assert socket.receive_json()["code"] == "model_not_installed"


def _sign(client: TestClient, payload: bytes, **changes: Any) -> list[dict[str, Any]]:
    messages: list[dict[str, Any]] = []
    with client.websocket_connect("/v1/sign/stream") as socket:
        socket.send_text(json.dumps(SIGN | changes))
        first = socket.receive_json()
        messages.append(first)
        if first["type"] == "ready":
            socket.send_bytes(payload)
            socket.send_text('{"type": "stop"}')
            while messages[-1]["type"] not in ("stopped", "error"):
                messages.append(socket.receive_json())
    return messages


def test_signing_is_segmented_but_never_translated(client: TestClient) -> None:
    motion = np.concatenate([frames(2, hand_hz=1.5), frames(1.5, start_ms=2000)])
    messages = _sign(client, motion.astype("<f4").tobytes())
    utterances = [m for m in messages if m["type"] == "utterance"]
    assert len(utterances) == 1
    outcome = utterances[0]["outcome"]
    assert (outcome["status"], outcome["reason"]) == ("unavailable", "no_provider")
    assert outcome["text"] is None
    assert outcome["cues"]["hands_used"] == 2


def test_bad_landmarks_are_refused(client: TestClient) -> None:
    assert _sign(client, b"abc")[-1]["code"] == "bad_landmarks"


def test_other_landmark_layouts_are_refused(client: TestClient) -> None:
    assert _sign(client, b"", layout_version=2)[-1]["code"] == "layout_version"
