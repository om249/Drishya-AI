import re
from collections import OrderedDict
from time import monotonic

from starlette.responses import JSONResponse

from app.core.config import get_settings
from app.core.operations import ASYNC_WORK, unavailable

DOCUMENT_UPLOAD_ROUTES = {"/api/resumes/upload", "/api/resume-builder/import", "/api/resume-builder/job-document"}
DOCUMENT_EXPORT_ROUTE = re.compile(r"/api/resume-builder/[0-9]+/docx")


class RequestLimits:
    """Bound request bodies and auth traffic per worker."""

    MAX_BYTES = 6 * 1024 * 1024
    AUTH_WINDOW = 60
    AUTH_LIMIT = 12
    MAX_CLIENTS = 8192

    def __init__(self, app):
        self.app = app
        self.auth_attempts: OrderedDict[str, tuple[float, int]] = OrderedDict()
        self.expensive_attempts: OrderedDict[str, tuple[float, int]] = OrderedDict()
        self.active_documents = 0

    def within_limit(self, attempts_by_client, client: str, limit: int) -> bool:
        now = monotonic()
        earliest = now - self.AUTH_WINDOW
        while attempts_by_client and next(iter(attempts_by_client.values()))[0] <= earliest:
            attempts_by_client.popitem(last=False)
        current = attempts_by_client.get(client)
        if current is None:
            if len(attempts_by_client) >= self.MAX_CLIENTS:
                return False
            attempts_by_client[client] = (now, 1)
            return True
        started, attempts = current
        if attempts >= limit:
            return False
        attempts_by_client[client] = (started, attempts + 1)
        return True

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def secured_send(message):
            if message["type"] == "http.response.start":
                message["headers"].extend([
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"cache-control", b"no-store"),
                ])
            await send(message)

        settings = get_settings()
        path, method = scope["path"].rstrip("/"), scope["method"]
        if (reason := unavailable(path, method, settings)) is not None:
            response = JSONResponse({"detail": reason}, status_code=503, headers={"Retry-After": "60"})
            await response(scope, receive, secured_send)
            return

        client = (scope.get("client") or ("unknown",))[0]
        auth_attempt = method == "POST" and path.startswith("/api/auth/") and path != "/api/auth/logout"
        costly_attempt = settings.deployed and method == "POST" and ASYNC_WORK.fullmatch(path)
        if (
            (auth_attempt and not self.within_limit(self.auth_attempts, client, self.AUTH_LIMIT))
            or (costly_attempt and not self.within_limit(self.expensive_attempts, client, settings.ai_requests_per_minute))
        ):
            response = JSONResponse({"detail": "Too many requests. Try again shortly."}, 429, headers={"Retry-After": "60"})
            await response(scope, receive, secured_send)
            return

        document_limit = settings.document_max_concurrency
        is_document = (
            (method == "POST" and path in DOCUMENT_UPLOAD_ROUTES)
            or (method == "GET" and DOCUMENT_EXPORT_ROUTE.fullmatch(path) is not None)
        )
        if not document_limit or not is_document:
            await self.forward(scope, receive, secured_send)
            return

        if self.active_documents >= document_limit:
            response = JSONResponse(
                {"detail": "Document processing is busy. Try again shortly."},
                503, headers={"Retry-After": "3"},
            )
            await response(scope, receive, secured_send)
            return

        self.active_documents += 1
        try:
            await self.forward(scope, receive, secured_send)
        finally:
            self.active_documents -= 1

    async def forward(self, scope, receive, send):
        if scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > self.MAX_BYTES:
                response = JSONResponse({"detail": "Request is too large."}, 413)
                await response(scope, receive, send)
                return
            body.extend(chunk)
            if not message.get("more_body"):
                break

        delivered = False

        async def bounded_receive():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, bounded_receive, send)
