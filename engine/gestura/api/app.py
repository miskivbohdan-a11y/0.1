"""FastAPI application factory."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .. import __version__
from ..contracts import EngineError
from ..services import Services
from . import http, streams, training


def create_app(services: Services) -> FastAPI:
    # Interactive docs load scripts from a CDN, so they stay off in the running app.
    app = FastAPI(title="Gestura engine", version=__version__, docs_url=None, redoc_url=None)
    app.state.services = services
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(services.config.allowed_origins),
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["authorization", "content-type"],
    )

    @app.exception_handler(EngineError)
    async def engine_error(_: Request, error: EngineError) -> JSONResponse:
        return JSONResponse(
            {"code": str(error.code), "message": error.message}, status_code=error.http_status
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0]
        where = ".".join(str(p) for p in first["loc"][1:])
        # Never echo the input: it may contain a private message.
        return JSONResponse(
            {"code": "invalid_request", "message": f"{where}: {first['msg']}"}, status_code=422
        )

    app.include_router(http.router)
    app.include_router(http.admin)
    app.include_router(training.router)
    app.include_router(streams.router)
    return app
