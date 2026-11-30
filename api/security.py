"""Request hardening for the public API: CORS policy, rate limiting and body-size limits.

Everything is configured by environment variables so production stays locked down by default:

- ``MO_CORS_ORIGINS``          comma-separated exact origins allowed to call the API from a
                               browser. Default: the production web app only.
- ``MO_CORS_ALLOW_LOCALHOST``  ``1`` to also allow http://localhost:* and 127.0.0.1:* (local
                               development and tests only).
- ``MO_RATE_LIMIT``            requests per client across all endpoints. Default ``30/minute``.
- ``MO_CLIENT_IP_HEADER``      header holding the visitor's real IP, set by the edge proxy.
                               Default ``cf-connecting-ip``: the API is served through
                               Cloudflare, which overwrites any value a client sends.
"""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

PRODUCTION_ORIGIN = "https://mo-terminal.vercel.app"
LOCALHOST_ORIGIN_REGEX = r"http://(localhost|127\.0\.0\.1)(:\d+)?"
DEFAULT_RATE_LIMIT = "30/minute"
DEFAULT_CLIENT_IP_HEADER = "cf-connecting-ip"
# A 100 KB CSV becomes at most ~2x larger once JSON-escaped; anything beyond this is not a
# legitimate request and is refused before it is read into memory.
MAX_BODY_BYTES = 256 * 1024

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]


def _env_flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in {"1", "true", "yes"}


def cors_origins() -> list[str]:
    raw = os.environ.get("MO_CORS_ORIGINS", "").strip()
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return origins or [PRODUCTION_ORIGIN]


def cors_origin_regex() -> str | None:
    return LOCALHOST_ORIGIN_REGEX if _env_flag("MO_CORS_ALLOW_LOCALHOST") else None


def client_key(request: Request) -> str:
    """The visitor's IP: from the trusted edge header when present, else the socket peer."""
    header = os.environ.get("MO_CLIENT_IP_HEADER", DEFAULT_CLIENT_IP_HEADER).strip().lower()
    if header:
        value = request.headers.get(header, "").split(",")[0].strip()
        if value:
            return value
    return request.client.host if request.client else "unknown"


limiter = Limiter(
    key_func=client_key,
    application_limits=[os.environ.get("MO_RATE_LIMIT", DEFAULT_RATE_LIMIT)],
    storage_uri="memory://",
    strategy="moving-window",
)


def exempt[F: Callable[..., Any]](endpoint: F) -> F:
    """Exclude an endpoint from rate limiting (typed wrapper: slowapi has no type hints)."""
    limiter.exempt(endpoint)  # type: ignore[no-untyped-call]  # only records the route name
    return endpoint


def rate_limit_exceeded(_: Request, exc: Exception) -> Response:
    detail = exc.detail if isinstance(exc, RateLimitExceeded) else "rate limit"
    return JSONResponse(
        status_code=429,
        content={"detail": f"Too many requests ({detail}). Please wait a minute and try again."},
        headers={"Retry-After": "60"},
    )


class BodySizeLimitMiddleware:
    """Reject request bodies above ``max_bytes`` with 413 before the app sees them.

    The declared Content-Length is checked first; then the body is read here, chunk by chunk,
    so a streamed upload without a declared length is cut off at the limit too. Bodies within
    the limit are handed to the app unchanged (FastAPI would buffer them anyway)."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        declared = dict(scope.get("headers") or []).get(b"content-length")
        if declared is not None and (not declared.isdigit() or int(declared) > self.max_bytes):
            await self._reject(scope, receive, send)
            return

        body = bytearray()
        more_body = True
        while more_body:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body += message.get("body", b"")
            more_body = message.get("more_body", False)
            if len(body) > self.max_bytes:
                await self._reject(scope, receive, send)
                return

        delivered = False

        async def replay() -> Message:
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

    async def _reject(self, scope: Scope, receive: Receive, send: Send) -> None:
        response = JSONResponse(
            status_code=413,
            content={"detail": f"Request too large (limit {self.max_bytes // 1024} KB)."},
        )
        await response(scope, receive, send)
