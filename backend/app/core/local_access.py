import os
from typing import List

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import Headers
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

DEFAULT_ALLOWED_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
ALLOWED_HOSTS = ["localhost", "127.0.0.1"]


def get_allowed_origins() -> List[str]:
    """Orígenes que pueden usar la API. `TASKFLOW_ALLOWED_ORIGINS` (separados por comas) los sustituye."""
    configured = [
        origin.strip().rstrip("/")
        for origin in os.getenv("TASKFLOW_ALLOWED_ORIGINS", "").split(",")
        if origin.strip()
    ]
    # "*" anularía la protección: la API no tiene autenticación.
    return [origin for origin in configured if origin != "*"] or list(DEFAULT_ALLOWED_ORIGINS)


class RejectForeignOriginMiddleware:
    """Corta peticiones de otras webs.

    CORS solo impide que lean la respuesta: un POST simple se ejecutaría igualmente.
    """

    def __init__(self, app: ASGIApp, allowed_origins: List[str]) -> None:
        self.app = app
        self.allowed_origins = set(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in {"http", "websocket"}:
            origin = Headers(scope=scope).get("origin")
            if origin is not None and origin not in self.allowed_origins:
                response = JSONResponse({"detail": "Origin not allowed."}, status_code=403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


def restrict_to_local_app(app: FastAPI) -> None:
    allowed_origins = get_allowed_origins()
    # El último middleware añadido es el primero en ejecutarse.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(RejectForeignOriginMiddleware, allowed_origins=allowed_origins)
    # Evita DNS rebinding: un dominio ajeno que resuelva a 127.0.0.1.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)
