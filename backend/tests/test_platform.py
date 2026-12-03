from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import insert, select

from test_workflows import environment, pg_engine, user

from app.core import operations, request_limits
from app.core.config import Settings, get_settings
from app.models.college import Institution, InstitutionMember
from app.models.platform import PlatformAudit, PlatformOperator
from app.api.routes import resume


def test_deployed_settings_reject_development_values(tmp_path):
    data = {
        "app_environment": "staging",
        "database_url": "postgresql+psycopg://local:test@127.0.0.1/drishya_test",
        "secret_key": "a-random-shaped-test-fixture-5ivm6p78GI1",
        "allowed_hosts": "staging.example.org",
        "frontend_origins": "https://staging.example.org",
        "upload_root": tmp_path,
        "_env_file": None,
    }
    settings = Settings(**data)
    assert settings.origins == ["https://staging.example.org"]
    assert settings.hosts == ["staging.example.org"]
    for override in (
        {"secret_key": "weak"},
        {"allowed_hosts": "*"},
        {"frontend_origins": "http://staging.example.org"},
        {"frontend_origins": "https://staging.example.org/#"},
        {"upload_root": tmp_path / "missing"},
    ):
        with pytest.raises(ValidationError):
            Settings(**(data | override))


def test_maintenance_does_not_block_existing_turns_or_draft_saves(environment, monkeypatch):
    client, _ = environment
    _, headers = user(environment, "maintenance@example.com")
    settings = get_settings().model_copy(update={"maintenance_mode": True, "nova_video_enabled": False})
    monkeypatch.setattr(operations, "get_settings", lambda: settings)
    monkeypatch.setattr(request_limits, "get_settings", lambda: settings)
    for route in ("/api/interviews", "/api/interviews/432/start", "/api/resume-builder/", "/api/resumes/upload"):
        result = client.post(route, headers=headers)
        assert result.status_code == 503 and "x-request-id" in result.headers
    assert client.post("/api/interviews/432/answer", headers=headers, json={
        "question_id": 1, "answer_text": "Already practicing",
    }).status_code == 404
    assert client.get("/api/resume-builder", headers=headers).status_code == 200
    status = client.get("/api/platform/status").json()
    assert status["maintenance"] and not status["features"]["nova_video"]
    assert client.get("/health/live").json() == {"status": "alive"}
    assert client.get("/health/ready").status_code == 200


def test_operator_is_independent_of_institution_and_audits_feedback(environment):
    client, db = environment
    customer_id, customer = user(environment, "reporter@example.com")
    institution_admin, institution_access = user(environment, "institution-admin@example.com")
    operator_id, operator = user(environment, "operator@example.com")
    tenant = db.execute(insert(Institution).values(name="Test Institution").returning(Institution.id)).scalar_one()
    db.execute(insert(InstitutionMember).values(user_id=institution_admin, institution_id=tenant, role="admin"))
    db.execute(insert(PlatformOperator).values(user_id=operator_id))
    prefix = "/api/platform"
    assert client.get(prefix + "/operator/overview", headers=institution_access).status_code == 403
    assert client.get(prefix + "/account", headers=operator).json() == {"operator": True}
    response = client.post(prefix + "/feedback", headers=customer, json={
        "title": "Request my information", "description": "Please prepare a copy of my account information.", "category": "data-export",
    })
    assert response.status_code == 201, response.text
    item = response.json()
    assert client.get(prefix + "/feedback", headers=institution_access).json()["items"] == []
    queue = client.get(prefix + "/operator/feedback?category=data-export", headers=operator)
    assert queue.json()["items"][0]["reporter_id"] == customer_id
    route = prefix + f'/operator/feedback/{item["id"]}'
    update = {"status": "under-review", "notes": "Check identity before fulfillment."}
    assert client.patch(route, headers=customer, json=update).status_code == 403
    result = client.patch(route, headers=operator, json=update)
    assert result.status_code == 200, result.text
    published = client.get(prefix + "/feedback", headers=customer).json()["items"][0]
    assert published["status"] == "under-review" and "notes" not in published
    assert db.execute(select(PlatformAudit.action)).scalar_one() == "feedback-reviewed"
    assert client.get(prefix + "/operator/overview", headers=operator).status_code == 200


def test_private_upload_paths_survive_host_change(environment, monkeypatch, tmp_path):
    monkeypatch.setattr(resume, "RESUME_STORAGE_DIR", tmp_path)
    filename = "a" * 32 + ".docx"
    expected = tmp_path / "42" / filename
    assert resume.resolve_storage_path("42/" + filename, 42) == expected
    legacy = str(Path("previous") / "private_uploads" / "resumes" / "42" / filename).replace("/", "\\")
    assert resume.resolve_storage_path("C:\\" + legacy, 42) == expected
    with pytest.raises(resume.HTTPException):
        resume.resolve_storage_path("43/" + filename, 42)
