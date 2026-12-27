"""Downloads, verifies, installs and removes models. Nothing is downloaded without a request."""

from __future__ import annotations

import hashlib
import json
import logging
import shutil
import tarfile
import threading
from enum import StrEnum
from pathlib import Path, PurePosixPath

import httpx

from ..contracts import EngineError, Model
from .catalog import CatalogEntry, load_catalog

log = logging.getLogger(__name__)
_MARKER = "installed.json"
_CHUNK = 1 << 20


class InstallState(StrEnum):
    NOT_INSTALLED = "not_installed"
    DOWNLOADING = "downloading"
    INSTALLING = "installing"
    INSTALLED = "installed"
    FAILED = "failed"


class ModelStatus(Model):
    entry: CatalogEntry
    state: InstallState
    received_bytes: int = 0
    installed_bytes: int = 0
    error: str | None = None


class _Cancelled(Exception):
    pass


class _Job:
    def __init__(self) -> None:
        self.state = InstallState.DOWNLOADING
        self.received = 0
        self.error: str | None = None
        self.cancel = threading.Event()
        self.thread: threading.Thread | None = None

    @property
    def active(self) -> bool:
        return self.state in (InstallState.DOWNLOADING, InstallState.INSTALLING)


class ModelManager:
    def __init__(self, models_dir: Path, catalog: dict[str, CatalogEntry] | None = None) -> None:
        self._dir = models_dir
        self._catalog = catalog if catalog is not None else load_catalog()
        self._jobs: dict[str, _Job] = {}
        self._lock = threading.Lock()

    # --- Queries ---------------------------------------------------------------------------

    def entry(self, model_id: str) -> CatalogEntry:
        try:
            return self._catalog[model_id]
        except KeyError:
            raise EngineError("unknown_model", f"Unknown model '{model_id}'.", 404) from None

    def known(self, model_id: str) -> bool:
        return model_id in self._catalog

    def is_installed(self, model_id: str) -> bool:
        if model_id not in self._catalog:
            return False
        entry = self._catalog[model_id]
        root = self._dir / model_id
        return (root / _MARKER).is_file() and all(
            (root / f).is_file() for f in entry.files.values()
        )

    def files(self, model_id: str) -> dict[str, Path]:
        entry = self.entry(model_id)
        if not self.is_installed(model_id):
            raise EngineError("model_not_installed", f"{entry.name} is not installed.", 409)
        return {role: self._dir / model_id / name for role, name in entry.files.items()}

    def status(self, model_id: str) -> ModelStatus:
        entry = self.entry(model_id)
        job = self._jobs.get(model_id)
        if job and (job.active or job.state is InstallState.FAILED):
            return ModelStatus(
                entry=entry, state=job.state, received_bytes=job.received, error=job.error
            )
        if self.is_installed(model_id):
            marker = json.loads((self._dir / model_id / _MARKER).read_text("utf-8"))
            return ModelStatus(
                entry=entry,
                state=InstallState.INSTALLED,
                installed_bytes=int(marker.get("bytes", 0)),
            )
        return ModelStatus(entry=entry, state=InstallState.NOT_INSTALLED)

    def list(self) -> list[ModelStatus]:
        return [self.status(model_id) for model_id in self._catalog]

    # --- Changes ---------------------------------------------------------------------------

    def install(self, model_id: str) -> ModelStatus:
        entry = self.entry(model_id)
        with self._lock:
            job = self._jobs.get(model_id)
            if (job and job.active) or self.is_installed(model_id):
                return self.status(model_id)
            self._require_space(entry)
            job = _Job()
            job.thread = threading.Thread(
                target=self._run, args=(entry, job), name=f"install-{model_id}", daemon=True
            )
            self._jobs[model_id] = job
            job.thread.start()
        return self.status(model_id)

    def cancel(self, model_id: str) -> None:
        self.entry(model_id)
        if (job := self._jobs.get(model_id)) and job.active:
            job.cancel.set()

    def wait(self, model_id: str, timeout: float | None = None) -> None:
        if (job := self._jobs.get(model_id)) and job.thread:
            job.thread.join(timeout)

    def remove(self, model_id: str) -> None:
        self.entry(model_id)
        if (job := self._jobs.get(model_id)) and job.active:
            raise EngineError("model_busy", "Cancel the download before removing it.", 409)
        self._jobs.pop(model_id, None)
        shutil.rmtree(self._dir / model_id, ignore_errors=True)

    # --- Installation ----------------------------------------------------------------------

    def _require_space(self, entry: CatalogEntry) -> None:
        self._dir.mkdir(parents=True, exist_ok=True)
        needed = entry.download_bytes * 3  # archive plus unpacked files, with headroom
        if shutil.disk_usage(self._dir).free < needed:
            gigabytes = needed / 1e9
            raise EngineError(
                "disk_full", f"At least {gigabytes:.1f} GB free space is needed.", 507
            )

    def _run(self, entry: CatalogEntry, job: _Job) -> None:
        archive = self._dir / f".{entry.id}.download"
        staging = self._dir / f".{entry.id}.staging"
        try:
            self._download(entry, job, archive)
            job.state = InstallState.INSTALLING
            size = self._unpack(entry, job, archive, staging)
            marker = {"id": entry.id, "sha256": entry.sha256, "bytes": size}
            (staging / _MARKER).write_text(json.dumps(marker), "utf-8")
            target = self._dir / entry.id
            shutil.rmtree(target, ignore_errors=True)
            staging.rename(target)
            job.state = InstallState.INSTALLED
        except _Cancelled:
            job.state = InstallState.NOT_INSTALLED
        except httpx.HTTPError as error:
            log.warning("download of %s failed: %s", entry.id, type(error).__name__)
            job.error = "The download failed. Check the internet connection and try again."
            job.state = InstallState.FAILED
        except (OSError, tarfile.TarError, EngineError) as error:
            log.warning("install of %s failed: %s", entry.id, error)
            job.error = str(error)
            job.state = InstallState.FAILED
        finally:
            archive.unlink(missing_ok=True)
            shutil.rmtree(staging, ignore_errors=True)

    def _download(self, entry: CatalogEntry, job: _Job, archive: Path) -> None:
        digest = hashlib.sha256()
        with (
            httpx.stream("GET", entry.url, follow_redirects=True, timeout=30) as response,
            archive.open("wb") as out,
        ):
            response.raise_for_status()
            for chunk in response.iter_bytes(_CHUNK):
                if job.cancel.is_set():
                    raise _Cancelled
                job.received += len(chunk)
                if job.received > entry.download_bytes:
                    break
                digest.update(chunk)
                out.write(chunk)
        if job.received != entry.download_bytes or digest.hexdigest() != entry.sha256:
            raise EngineError(
                "checksum_mismatch",
                "The downloaded file does not match its expected checksum, so it was discarded.",
            )

    @staticmethod
    def _unpack(entry: CatalogEntry, job: _Job, archive: Path, staging: Path) -> int:
        """Extracts only the listed files, by name, so an archive cannot write anywhere else."""
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir(parents=True)
        wanted = {str(PurePosixPath(entry.archive_root, f)): f for f in entry.files.values()}
        size = 0
        with tarfile.open(archive, "r:*") as tar:
            for member in tar:
                if job.cancel.is_set():
                    raise _Cancelled
                name = wanted.pop(str(PurePosixPath(member.name)), None)
                if name is None:
                    continue
                source = tar.extractfile(member) if member.isfile() else None
                if source is None:
                    raise EngineError("bad_archive", f"'{name}' is not a regular file.")
                destination = staging / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                with source, destination.open("wb") as out:
                    shutil.copyfileobj(source, out, _CHUNK)
                size += member.size
                if not wanted:
                    break
        if wanted:
            raise EngineError("bad_archive", f"Missing files: {', '.join(sorted(wanted))}")
        return size
