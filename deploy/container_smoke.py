"""Exercise an isolated Compose project over its private edge."""

import io
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from docx import Document

HOST = "staging.example.test"
BASE = os.environ.get("DRISHYA_SMOKE_BASE", "http://web:8080")
PROFILE = os.environ.get("APP_ENVIRONMENT", "staging")
OWNER = "owner@drishya.example.org"
OTHER = "other@drishya.example.org"
PASSWORD = "Isolated container test password"
LABEL = "staging-smoke.docx"
BODY = "Synthetic resume for staging persistence and authorization smoke testing."


def request(path, *, token=None, payload=None, raw=None, media_type="application/json"):
    headers = {"Host": HOST}
    if token:
        headers["Authorization"] = "Bearer " + token
    if payload is not None:
        raw = json.dumps(payload).encode()
    if raw is not None:
        headers["Content-Type"] = media_type
    try:
        with urlopen(Request(BASE + path, data=raw, headers=headers), timeout=12) as response:
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()


def wait_for_edge():
    for _ in range(40):
        try:
            code, _, body = request("/health/ready")
            if code == 200 and json.loads(body) == {"status": "ready"}:
                return
        except URLError:
            pass
        time.sleep(2)
    raise AssertionError("Edge readiness never returned 200.")


def seed_testers():
    from app.core.config import get_settings
    from app.core.security import hash_password
    from app.database.connection import SessionLocal
    from app.models.user import User

    settings = get_settings()
    assert settings.app_environment == PROFILE and settings.hosts == [HOST]
    if PROFILE == "staging":
        assert settings.invited_emails == {OWNER, OTHER}
    else:
        assert not settings.public_registration_enabled
    with SessionLocal.begin() as db:
        assert not db.query(User).first(), "Run only in a fresh smoke-test database."
        db.add_all(User(name="Synthetic tester", email=email, password_hash=hash_password(PASSWORD)) for email in (OWNER, OTHER))


def login(email):
    code, _, body = request("/api/auth/login", payload={"email": email, "password": PASSWORD})
    assert code == 200, f"Login returned {code}"
    return json.loads(body)["access_token"]


def upload(token):
    doc = Document()
    doc.add_paragraph(BODY)
    file = io.BytesIO()
    doc.save(file)
    part = (
        '--fixture-boundary\r\nContent-Disposition: form-data; name="file"; filename="staging-smoke.docx"\r\n'
        "Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n"
    ).encode()
    code, _, _ = request("/api/resumes/upload", token=token,
                         raw=part + file.getvalue() + b"\r\n--fixture-boundary--\r\n",
                         media_type="multipart/form-data; boundary=fixture-boundary")
    assert code == 201, f"Private upload returned {code}"


def check_file(owner, other):
    code, _, body = request("/api/resumes", token=owner)
    assert code == 200
    user_files = json.loads(body)
    resume = next(item for item in user_files if item["filename"] == LABEL)
    path = f'/api/resumes/{resume["id"]}/file'
    code, headers, data = request(path, token=owner)
    assert code == 200 and headers["Cache-Control"] == "no-store"
    assert Document(io.BytesIO(data)).paragraphs[0].text == BODY
    assert request(path, token=other)[0] == 404
    assert request(path)[0] == 401


def check_edge():
    code, headers, html = request("/safety-check/deep-link")
    assert code == 200 and b'<div id="root">' in html
    assert "frame-ancestors" in headers["Content-Security-Policy"]
    assert headers["X-Robots-Tag"] == "noindex, nofollow"
    code, _, status = request("/api/platform/status")
    expected_registration = "invite-only" if PROFILE == "staging" else "closed"
    assert code == 200 and json.loads(status)["registration"] == expected_registration
    assert request("/api/auth/register", payload={
        "email": "outsider@drishya.example.org", "name": "Outside tester", "password": PASSWORD,
    })[0] == 403


if __name__ == "__main__":
    import sys

    wait_for_edge()
    if "persist" in sys.argv:
        check_file(login(OWNER), login(OTHER))
        print("Authentication and private upload persistence survived API replacement.")
    else:
        seed_testers()
        check_edge()
        owner_token = login(OWNER)
        upload(owner_token)
        check_file(owner_token, login(OTHER))
        print("Edge, readiness, registration gate, authentication and private uploads passed.")
