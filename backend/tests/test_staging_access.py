from pydantic import SecretStr

from test_workflows import environment, pg_engine, user

from app.api import dependencies
from app.api.routes import auth
from app.core import operations
from app.core.config import get_settings


def test_staging_invite_gate_applies_to_registration_login_and_existing_tokens(environment, monkeypatch):
    client, _ = environment
    _, previously_allowed = user(environment, "removed@drishya.example.org")
    original = get_settings()
    staging = original.model_copy(update={
        "app_environment": "staging", "staging_invited_emails": SecretStr(" Tester@drishya.example.org "),
    })
    monkeypatch.setattr(auth, "get_settings", lambda: staging)
    monkeypatch.setattr(dependencies, "get_settings", lambda: staging)
    monkeypatch.setattr(operations, "get_settings", lambda: staging)
    mail = {}
    monkeypatch.setattr(auth, "send_registration_otp", lambda to, code: mail.update({to: code}))
    registration = {"name": "Staging Tester", "password": "A sound test password"}
    outsider = "outsider@drishya.example.org"
    assert client.post("/api/auth/register", json={**registration, "email": outsider}).status_code == 403
    assert client.post("/api/auth/verify-registration", json={"email": outsider, "code": "123456"}).status_code == 403
    assert client.post("/api/auth/resend-verification", json={"email": outsider}).status_code == 403
    assert not mail
    assert client.get("/api/users/me", headers=previously_allowed).status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "removed@drishya.example.org", "password": registration["password"],
    }).status_code == 401

    email = "tester@drishya.example.org"
    mode = client.get("/api/platform/status").json()
    assert mode["registration"] == "invite-only" and email not in str(mode)
    assert client.post("/api/auth/register", json={**registration, "email": email}).status_code == 202
    assert client.post("/api/auth/verify-registration", json={"email": email, "code": mail[email]}).status_code == 201
    assert client.post("/api/auth/login", json={"email": email, "password": registration["password"]}).status_code == 200
    closed = staging.model_copy(update={"staging_invited_emails": SecretStr("")})
    assert closed.registration_mode == "closed" and not closed.permits_account(email)
    assert original.permits_account(email)
