"""Authentication for a server that only the desktop app may use."""

from __future__ import annotations

import hmac

from fastapi import Request, WebSocket

from ..config import EngineConfig
from ..contracts import EngineError


def _matches(given: str, *accepted: str) -> bool:
    return any([hmac.compare_digest(given.encode(), a.encode()) for a in accepted])


def _config(connection: Request | WebSocket) -> EngineConfig:
    config: EngineConfig = connection.app.state.services.config
    return config


def _bearer(request: Request) -> str:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token if scheme.lower() == "bearer" else ""


async def require_token(request: Request) -> None:
    config = _config(request)
    if not _matches(_bearer(request), config.token, config.admin_token):
        raise EngineError("unauthorized", "Missing or wrong token.", 401)


async def require_admin(request: Request) -> None:
    """For calls that take file paths. Only the desktop main process holds this token."""
    if not _matches(_bearer(request), _config(request).admin_token):
        raise EngineError("unauthorized", "This call is reserved for the desktop shell.", 403)


def websocket_allowed(websocket: WebSocket, token: str) -> bool:
    config = _config(websocket)
    origin = websocket.headers.get("origin")
    # Browsers do not apply CORS to WebSockets, so the origin is checked here.
    return (origin is None or origin in config.allowed_origins) and _matches(token, config.token)
