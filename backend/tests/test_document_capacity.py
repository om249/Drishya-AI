from anyio import Event, create_task_group, run

from app.core import request_limits
from app.core.config import get_settings
from test_workflows import environment, pg_engine


def test_document_admission_releases_slot_after_request(environment, monkeypatch):
    settings = get_settings().model_copy(update={"document_max_concurrency": 1})
    monkeypatch.setattr(request_limits, "get_settings", lambda: settings)

    async def exercise():
        upload_started = Event()
        finish_upload = Event()

        async def endpoint(scope, receive, send):
            if scope["method"] == "POST":
                assert (await receive())["body"] == b"synthetic"
                upload_started.set()
                await finish_upload.wait()
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": b"ok"})

        middleware = request_limits.RequestLimits(endpoint)

        async def request(method, path):
            messages = []

            async def receive():
                return {"type": "http.request", "body": b"synthetic"}

            async def send(message):
                messages.append(message)

            await middleware({"type": "http", "method": method, "path": path}, receive, send)
            return messages[0]

        async def upload():
            assert (await request("POST", "/api/resumes/upload"))["status"] == 200

        async with create_task_group() as group:
            group.start_soon(upload)
            await upload_started.wait()
            blocked = await request("GET", "/api/resume-builder/10/docx")
            assert blocked["status"] == 503
            assert (b"retry-after", b"3") in blocked["headers"]
            assert (await request("GET", "/health/ready"))["status"] == 200
            finish_upload.set()

        assert (await request("GET", "/api/resume-builder/10/docx"))["status"] == 200

    run(exercise)
