"""Routes for training phrase models. Clips arrive as landmarks; video never reaches the engine."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response

from ..contracts import EngineError, Model
from ..sign_recognition.landmarks import LandmarkSequence
from ..training.jobs import JobRequest, JobView
from ..training.store import ModelCard
from .http import Engine
from .security import require_token

router = APIRouter(prefix="/v1", dependencies=[Depends(require_token)])
MAX_CLIP_BYTES = 16 * 1024 * 1024


class EnableRequest(Model):
    enabled: bool


@router.post("/training", status_code=201)
def create_training(engine: Engine, body: JobRequest) -> JobView:
    engine.registry.sign(body.sign_language)
    return engine.training.create(body)


@router.get("/training")
def current_training(engine: Engine) -> JobView | None:
    return engine.training.current()


@router.post("/training/{job_id}/clips", status_code=204)
async def add_clip(
    engine: Engine,
    request: Request,
    job_id: str,
    signer: Annotated[str, Query(min_length=1, max_length=80)],
    message: Annotated[str | None, Query(max_length=64)] = None,
) -> Response:
    payload = bytearray()
    async for chunk in request.stream():
        payload += chunk
        if len(payload) > MAX_CLIP_BYTES:
            raise EngineError("clip_too_large", "The clip is too long.", 413)
    try:
        sequence = LandmarkSequence.from_compact(bytes(payload))
    except ValueError as error:
        raise EngineError("bad_landmarks", str(error)) from error
    engine.training.get(job_id).add(message, signer, sequence)
    return Response(status_code=204)


@router.post("/training/{job_id}/start", status_code=202)
def start_training(engine: Engine, job_id: str) -> JobView:
    return engine.training.start(job_id)


@router.delete("/training/{job_id}", status_code=204)
def cancel_training(engine: Engine, job_id: str) -> Response:
    engine.training.cancel(job_id)
    return Response(status_code=204)


@router.get("/sign/{language}/model")
def phrase_model(engine: Engine, language: str) -> ModelCard | None:
    engine.registry.sign(language)
    return engine.phrase_models.card(language)


@router.post("/sign/{language}/model")
def enable_phrase_model(engine: Engine, language: str, body: EnableRequest) -> ModelCard:
    engine.registry.sign(language)
    return engine.phrase_models.enable(language, body.enabled)


@router.delete("/sign/{language}/model", status_code=204)
def remove_phrase_model(engine: Engine, language: str) -> Response:
    engine.registry.sign(language)
    engine.phrase_models.remove(language)
    return Response(status_code=204)
