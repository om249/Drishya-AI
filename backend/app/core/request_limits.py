from collections import OrderedDict
from time import monotonic

from starlette.responses import JSONResponse


class RequestLimits:
    """Bound request bodies and auth traffic per worker."""

    MAX_BYTES = 6 * 1024 * 1024
    AUTH_WINDOW = 60
    AUTH_LIMIT = 12
    MAX_CLIENTS = 8192

    def __init__(self, app):
        self.app = app
        self.auth_attempts: OrderedDict[str, tuple[float, int]] = OrderedDict()

    def auth_allowed(self, client: str) -> bool:
        now = monotonic()
        earliest = now - self.AUTH_WINDOW
        while self.auth_attempts and next(iter(self.auth_attempts.values()))[0] <= earliest:
            self.auth_attempts.popitem(last=False)
        current = self.auth_attempts.get(client)
        if current is None:
            if len(self.auth_attempts) >= self.MAX_CLIENTS:
                return False
            self.auth_attempts[client] = (now, 1)
            return True
        started, attempts = current
        if attempts >= self.AUTH_LIMIT:
            return False
        self.auth_attempts[client] = (started, attempts + 1)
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

        if (scope["method"] == "POST" and scope["path"].startswith("/api/auth/")
                and scope["path"] != "/api/auth/logout"):
            client = (scope.get("client") or ("unknown",))[0]
            if not self.auth_allowed(client):
                response = JSONResponse({"detail": "Too many requests. Try again shortly."}, 429, headers={"Retry-After": "60"})
                await response(scope, receive, secured_send)
                return

        if scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, secured_send)
            return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > self.MAX_BYTES:
                response = JSONResponse({"detail": "Request is too large."}, 413)
                await response(scope, receive, secured_send)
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

        await self.app(scope, bounded_receive, secured_send)
