"""One training run at a time, in the background. Clips stay in memory and are never written."""

from __future__ import annotations

import logging
import threading
import uuid
from enum import StrEnum

from ..contracts import EngineError, Model
from ..languages.schema import PackId
from ..sign_recognition.landmarks import LandmarkSequence
from .features import Clips, to_clips
from .store import Message, ModelCard, PhraseModelStore, SourceCredit
from .trainer import REJECT, Stopped, train

log = logging.getLogger(__name__)
MAX_CLIPS = 20_000


class JobRequest(Model):
    sign_language: PackId
    messages: list[Message]
    sources: list[SourceCredit]


class JobState(StrEnum):
    COLLECTING = "collecting"
    TRAINING = "training"
    DONE = "done"
    FAILED = "failed"


class JobView(Model):
    id: str
    sign_language: str
    state: JobState
    clips: int
    progress: float
    error: str | None
    card: ModelCard | None


class TrainingJob:
    def __init__(self, request: JobRequest) -> None:
        self.id = uuid.uuid4().hex
        self.request = request
        self.state = JobState.COLLECTING
        self.progress = 0.0
        self.error: str | None = None
        self.card: ModelCard | None = None
        self.stop = threading.Event()
        self._known = {m.id for m in request.messages}
        self._clips: list[Clips] = []
        self._labels: list[str] = []
        self._signers: list[str] = []

    def add(self, label: str | None, signer: str, sequence: LandmarkSequence) -> None:
        """`label` None: signing outside the list, or movement without signing."""
        if self.state is not JobState.COLLECTING:
            raise EngineError("already_started", "The training has already started.", 409)
        if label is not None and label not in self._known:
            raise EngineError("unknown_message", "This clip belongs to no message.")
        if len(self._clips) >= MAX_CLIPS:
            raise EngineError("too_many_clips", f"At most {MAX_CLIPS} clips fit.", 413)
        if len(sequence) < 5 or sequence.duration_ms < 200:
            raise EngineError("clip_too_short", "The clip is too short.")
        self._clips.append(to_clips(sequence))
        self._labels.append(REJECT if label is None else label)
        self._signers.append(signer)

    def run(self, store: PhraseModelStore) -> None:
        def progress(share: float) -> None:
            if self.stop.is_set():
                raise Stopped
            self.progress = round(share, 4)

        try:
            if not self._clips:
                raise EngineError("too_little_data", "There are no clips.", 409)
            trained = train(Clips.join(self._clips), self._labels, self._signers, progress=progress)
            self.card = store.save(
                self.request.sign_language, trained, self.request.messages, self.request.sources
            )
            self.state = JobState.DONE
        except Stopped:
            self.error, self.state = "stopped", JobState.FAILED
        except EngineError as error:
            self.error, self.state = error.code, JobState.FAILED
        except Exception:
            log.exception("training failed")
            self.error, self.state = "training_failed", JobState.FAILED
        finally:
            self._clips.clear()

    def view(self) -> JobView:
        return JobView(
            id=self.id,
            sign_language=self.request.sign_language,
            state=self.state,
            clips=len(self._labels),
            progress=self.progress,
            error=self.error,
            card=self.card,
        )


class TrainingService:
    def __init__(self, store: PhraseModelStore) -> None:
        self._store = store
        self._job: TrainingJob | None = None

    def create(self, request: JobRequest) -> JobView:
        if self._job is not None and self._job.state is JobState.TRAINING:
            raise EngineError("busy", "Another training is running.", 409)
        self._job = TrainingJob(request)
        return self._job.view()

    def get(self, job_id: str) -> TrainingJob:
        if self._job is None or self._job.id != job_id:
            raise EngineError("unknown_job", "This training no longer exists.", 404)
        return self._job

    def current(self) -> JobView | None:
        return self._job.view() if self._job else None

    def start(self, job_id: str) -> JobView:
        job = self.get(job_id)
        if job.state is not JobState.COLLECTING:
            raise EngineError("already_started", "The training has already started.", 409)
        job.state = JobState.TRAINING
        threading.Thread(target=job.run, args=(self._store,), daemon=True).start()
        return job.view()

    def cancel(self, job_id: str) -> None:
        job = self.get(job_id)
        job.stop.set()
        if job.state is JobState.COLLECTING:
            self._job = None
