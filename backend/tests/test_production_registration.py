from pydantic import SecretStr

from test_workflows import environment, pg_engine, user

from app.api.routes import auth
from app.core import operations
from app.core.config import get_settings


def test_public_production_registration_is_closed_then_explicitly_opened(environment, monkeypatch):
    client, _ = environment
    _, existing_access = user(environment, "existing@drishya.example.org")
    current = get_settings().model_copy(update={"app_environment": "production"})
    monkeypatch.setattr(auth, "get_settings", lambda: current)
    monkeypatch.setattr(operations, "get_settings", lambda: current)
    mail = {}
    monkeypatch.setattr(auth, "send_registration_otp", lambda to, code: mail.update({to: code}))

    def registration(email):
        return client.post("/api/auth/register", json={
            "email": email, "name": "Verified Candidate", "password": "A sound test password",
        })

    public = "public@drishya.example.org"
    admin = "operator@drishya.example.org"
    assert client.get("/api/platform/status").json()["registration"] == "closed"
    assert registration(public).status_code == 403
    assert client.get("/api/users/me", headers=existing_access).status_code == 200
    assert not mail

    current = current.model_copy(update={"production_prelaunch_emails": SecretStr(admin)})
    assert registration(admin).status_code == 202
    assert registration(admin).status_code == 429
    resent = client.post("/api/auth/resend-verification", json={"email": admin})
    assert resent.status_code == 429 and resent.headers["retry-after"] == "60"
    assert registration(public).status_code == 403
    assert client.post("/api/auth/verify-registration", json={"email": admin, "code": mail[admin]}).status_code == 201
    assert client.get("/api/platform/status").json()["registration"] == "invite-only"

    current = current.model_copy(update={
        "public_registration_enabled": True, "production_prelaunch_emails": SecretStr(""),
    })
    assert client.get("/api/platform/status").json()["registration"] == "open"
    assert registration(public).status_code == 202
    assert client.post("/api/auth/verify-registration", json={"email": public, "code": mail[public]}).status_code == 201
