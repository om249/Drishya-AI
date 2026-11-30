from sqlalchemy import select

from test_workflows import environment, pg_engine, user

from app.api.routes import institution_registration
from app.models.college import InstitutionAudit


def registration(name, email, website=None):
    return {
        "name": name, "institution_type": "training-institute", "website": website,
        "official_email": email, "country": "India", "representative": "Registration Test",
        "designation": "Director",
    }


def test_registration_verification_and_tenant_boundaries(environment, monkeypatch):
    client, connection = environment
    _, admin = user(environment, "director@campus.example.org")
    _, other = user(environment, "dean@other.example.org")
    base = "/api/college"
    profile = registration("Training Institute", "director@campus.example.org", "https://campus.example.org")
    assert client.post(base + "/registration", json=profile).status_code == 401
    result = client.post(base + "/registration", headers=admin, json=profile)
    assert result.status_code == 201, result.text
    org = result.json()
    assert org["role"] == "admin" and org["trust_status"] == "unverified"
    path = f'{base}/{org["id"]}'
    assert client.get(path, headers=other).status_code == 404
    assert client.get(path + "/verification", headers=other).status_code == 404
    assert client.post(path + "/verification", headers=other).status_code == 404
    assert client.post(base + "/registration", headers=admin, json={**profile, "name": "training  institute"}).status_code == 409
    invite = {"email": "student@example.com", "role": "student"}
    assert client.post(path + "/invitations", headers=admin, json=invite).status_code == 403

    verification = client.get(path + "/verification", headers=admin).json()
    record = verification["record"]
    assert record["name"] == "_drishya.campus.example.org"
    assert record["type"] == "TXT"

    def dns_lookup(host, expected):
        assert host == "campus.example.org" and expected == record["value"]
        return True

    monkeypatch.setattr(institution_registration, "dns_has_token", dns_lookup)
    verified = client.post(path + "/verification", headers=admin)
    assert verified.status_code == 200, verified.text
    assert verified.json() == {"status": "domain-verified", "domain": "campus.example.org", "record": None}
    assert client.post(path + "/verification", headers=admin).status_code == 200
    assert client.post(path + "/invitations", headers=admin, json=invite).status_code == 201
    assert list(connection.scalars(select(InstitutionAudit.action).where(
        InstitutionAudit.institution_id == org["id"],
    ).order_by(InstitutionAudit.id))) == ["registered", "domain-verified"]


def test_unverified_registration_without_domain_proof(environment, monkeypatch):
    client, _ = environment
    _, admin = user(environment, "director@example.com")
    base = "/api/college"
    payload = registration("Institute", "ceo@campus.example.org", "https://campus.example.org")
    result = client.post(base + "/registration", headers=admin, json=payload)
    assert result.status_code == 201
    path = f'{base}/{result.json()["id"]}/verification'
    assert client.get(path, headers=admin).json()["record"] is None
    assert client.post(path, headers=admin).status_code == 409

    payload = registration("Second institute", "director@example.com", "https://example.com")
    result = client.post(base + "/registration", headers=admin, json=payload)
    assert result.status_code == 201
    path = f'{base}/{result.json()["id"]}/verification'
    monkeypatch.setattr(institution_registration, "dns_has_token", lambda *_: False)
    assert client.post(path, headers=admin).status_code == 422
    assert client.post(path, headers=admin).status_code == 429
