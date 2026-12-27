"""Model downloads against a local web server, including damaged and hostile files."""

from __future__ import annotations

import hashlib
import io
import tarfile
import threading
from collections.abc import Iterator
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest

from gestura.contracts import EngineError
from gestura.models.catalog import CatalogEntry, load_catalog
from gestura.models.manager import InstallState, ModelManager


@pytest.fixture
def server(tmp_path: Path) -> Iterator[tuple[Path, str]]:
    root = tmp_path / "www"
    root.mkdir()

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *_: Any) -> None:
            pass

    http = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(root)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    yield root, f"http://127.0.0.1:{http.server_port}"
    http.shutdown()


def archive(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:bz2") as tar:
        for name, content in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(content)
            tar.addfile(info, io.BytesIO(content))
    return buffer.getvalue()


def install(
    tmp_path: Path, server: tuple[Path, str], content: bytes, **changes: Any
) -> tuple[ModelManager, Any]:
    root, url = server
    (root / "m.tar.bz2").write_bytes(content)
    fields: dict[str, Any] = {
        "id": "m", "kind": "speech_synthesis", "family": "piper", "name": "M", "summary": "",
        "languages": ["en"], "url": "https://example.invalid/m", "archive_root": "m",
        "sha256": hashlib.sha256(content).hexdigest(), "download_bytes": len(content),
        "files": {"model": "model.onnx"}, "licence": {"name": "x", "commercial_use": "allowed"},
    }  # fmt: skip
    # The catalogue only accepts https, so the test server's address is set after validation.
    entry = CatalogEntry.model_validate(fields | changes).model_copy(
        update={"url": f"{url}/m.tar.bz2"}
    )
    manager = ModelManager(tmp_path / "models", {"m": entry})
    manager.install("m")
    manager.wait("m", 10)
    return manager, manager.status("m")


def test_install_keeps_only_listed_files(tmp_path: Path, server: tuple[Path, str]) -> None:
    content = archive({"m/model.onnx": b"weights", "m/extra": b"x", "../../evil": b"x"})
    manager, status = install(tmp_path, server, content)
    assert status.state is InstallState.INSTALLED
    names = {p.name for p in tmp_path.rglob("*") if p.is_file()}
    assert names == {"m.tar.bz2", "model.onnx", "installed.json"}
    manager.remove("m")
    assert not manager.is_installed("m")
    with pytest.raises(EngineError, match="not installed"):
        manager.files("m")


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"sha256": "0" * 64}, "checksum"),
        ({"download_bytes": 10}, "checksum"),
        ({"files": {"model": "absent.onnx"}}, "Missing files"),
    ],
    ids=["wrong-hash", "wrong-size", "missing-file"],
)
def test_bad_downloads_leave_nothing_behind(
    tmp_path: Path, server: tuple[Path, str], changes: dict[str, Any], message: str
) -> None:
    _, status = install(tmp_path, server, archive({"m/model.onnx": b"weights"}), **changes)
    assert status.state is InstallState.FAILED
    assert message in status.error
    assert list((tmp_path / "models").iterdir()) == []


def test_unreachable_server_is_explained(tmp_path: Path) -> None:
    entry = next(iter(load_catalog().values())).model_copy(
        update={"url": "http://127.0.0.1:9/none", "id": "m", "download_bytes": 1}
    )
    manager = ModelManager(tmp_path, {"m": entry})
    manager.install("m")
    manager.wait("m", 10)
    assert "internet connection" in (manager.status("m").error or "")


def test_catalogue_is_pinned() -> None:
    for entry in load_catalog().values():
        assert entry.url.startswith("https://github.com/k2-fsa/sherpa-onnx/releases/download/")
        assert entry.licence.name
