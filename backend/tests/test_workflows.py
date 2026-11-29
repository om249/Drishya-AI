from datetime import datetime, timedelta, timezone
from io import BytesIO
import os
from secrets import token_urlsafe
from zipfile import ZipFile

from docx import Document
from fastapi.testclient import TestClient
import httpx
import pytest
from sqlalchemy import create_engine, event, insert, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

# App-level tests always override get_db and AI/SMTP integrations.
os.environ["SECRET_KEY"] = token_urlsafe(40)
os.environ["DATABASE_URL"] = "postgresql+psycopg://test@127.0.0.1/drishya_test"
for key in ("GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"):
    os.environ[key] = ""

from app.api.routes import auth, interviews, resume, resume_matching
from app.core.security import hash_password
from app.database.base import Base
from app.database.connection import get_db
from app.main import app
from app.models.college import Institution, InstitutionMember
from app.models.practice import AssessmentAttempt
from app.models.user import User
from app.schemas.nova import Evaluation, GeneratedQuestion
from app.schemas.practice import ScoredQuestion
from app.services.practice_catalog import ASSESSMENTS
from app.schemas.resume_analysis import ResumeAnalysis
from app.schemas.resume_matching import CareerPlan, JobRequirementAnalysis, LearningAction, ResumeJobMatchReport, SkillMatch
from app.services.ai.gemini_provider import GeminiProvider
from app.services.resume import analyzer, matcher


@compiles(JSONB, "sqlite")
def compile_jsonb(_type, _compiler, **_kwargs):
    return "JSON"


@pytest.fixture(scope="session")
def pg_engine():
    raw = os.getenv("DRISHYA_TEST_DATABASE_URL")
    if not raw:
        yield None
        return
    url = make_url(raw)
    assert url.host in ("127.0.0.1", "localhost") and url.database.startswith("drishya_test")
    engine = create_engine(url)
    yield engine
    engine.dispose()


@pytest.fixture
def environment(pg_engine, monkeypatch, tmp_path, request):
    if pg_engine is None:
        engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})

        @event.listens_for(engine, "connect")
        def activate_foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

        Base.metadata.create_all(engine)
    else:
        engine = pg_engine
    connection = engine.connect()
    transaction = connection.begin()
    monkeypatch.setattr(resume, "RESUME_STORAGE_DIR", tmp_path)
    monkeypatch.setattr(interviews, "send_interview_summary", lambda *_args: None)

    def db_override():
        with Session(connection, join_transaction_mode="create_savepoint") as db:
            yield db

    app.dependency_overrides[get_db] = db_override
    with TestClient(app, client=(request.node.name, 50000)) as client:
        yield client, connection
    app.dependency_overrides.clear()
    transaction.rollback()
    connection.close()
    if pg_engine is None:
        engine.dispose()


PASSWORD = "A sound test password"


def login(client, email, password=PASSWORD):
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def user(environment, email):
    client, connection = environment
    user_id = connection.execute(insert(User).values(
        name=email.split("@")[0], email=email, password_hash=hash_password(PASSWORD),
    ).returning(User.id)).scalar_one()
    return user_id, login(client, email)


def docx_resume():
    file = BytesIO()
    doc = Document()
    doc.add_paragraph("Built a Python inventory service using FastAPI, wrote automated tests, and deployed a project for a campus club.")
    doc.add_paragraph("candidate@example.com")
    doc.save(file)
    return file.getvalue()


class FakeNova:
    def __init__(self):
        self.requests = []
        self.questions = 0
        self.evaluations = 0

    def generate_structured(self, prompt, schema, temperature=0.2):
        self.requests.append(schema)
        if schema is ResumeAnalysis:
            assert "candidate@example.com" not in prompt
            return ResumeAnalysis(technical_skills=["Python", "FastAPI"], professional_summary="Built an inventory service")
        if schema is JobRequirementAnalysis:
            return JobRequirementAnalysis(required_skills=["Python", "SQL"], preferred_skills=["FastAPI"])
        if schema is ResumeJobMatchReport:
            return ResumeJobMatchReport(
                matched_skills=[
                    SkillMatch(skill="Python", category="required", status="matched", evidence="Python inventory service"),
                    SkillMatch(skill="FastAPI", category="preferred", status="matched", evidence="FastAPI project"),
                ],
                missing_skills=[SkillMatch(skill="SQL", category="required", status="missing")],
            )
        if schema is CareerPlan:
            return CareerPlan(
                learning_plan=[LearningAction(skill="SQL", priority="high", estimated_hours=8, exercise="Design and query an inventory database.")],
                resume_improvements=["Quantify tests"], portfolio_projects=["Inventory reporting tool"],
                interview_topics=["SQL joins"], immediate_actions=["Write a query"],
            )
        raise AssertionError(schema)

    def generate_question(self, prompt):
        self.questions += 1
        assert "FastAPI" in prompt and "SQL" in prompt
        assert "candidate@example.com" not in prompt
        return GeneratedQuestion(question_text=(
            "Which FastAPI concepts did you apply in the inventory service?"
            if self.questions == 1 else "How would you isolate concurrent inventory writes in a transaction?"
        ), question_type="technical")

    def evaluate_answer(self, _prompt):
        self.evaluations += 1
        return Evaluation(score=8, technical_accuracy=8, relevance=8, completeness=8, clarity=8,
                          strengths=["Clear example"], weaknesses=["Explain tradeoffs"], missing_concepts=[],
                          improvement_suggestions=["Explain transaction boundaries"], feedback="Clear example with room for detail.")


def test_account_resume_to_nova_workflow(environment, monkeypatch):
    client, _ = environment
    _, other = user(environment, "another@example.com")
    codes = {}
    monkeypatch.setattr(auth, "send_registration_otp", lambda recipient, code: codes.update({recipient: code}))
    email = "candidate@example.com"
    assert client.post("/api/auth/register", json={"name": "Candidate", "email": email, "password": PASSWORD}).status_code == 202
    assert client.post("/api/auth/verify-registration", json={"email": email, "code": codes[email]}).status_code == 201
    headers = login(client, email)
    fake = FakeNova()
    monkeypatch.setattr(analyzer, "get_ai_provider", lambda: fake)
    monkeypatch.setattr(matcher, "get_ai_provider", lambda: fake)
    monkeypatch.setattr(resume_matching, "get_ai_provider", lambda: fake)
    monkeypatch.setattr(interviews.interview_service, "provider", fake)
    docx_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    uploaded = client.post("/api/resumes/upload", headers=headers, files={"file": ("resume.docx", docx_resume(), docx_type)})
    assert uploaded.status_code == 201, uploaded.text
    resume_id = uploaded.json()["resume"]["id"]
    assert client.get(f"/api/resumes/{resume_id}/file", headers=headers).status_code == 200
    assert client.get(f"/api/resumes/{resume_id}/file", headers=other).status_code == 404
    assert client.post(f"/api/resumes/{resume_id}/analyze", headers=headers).status_code == 200

    job = {"title": "Python Engineer", "description": "Build FastAPI services. Python and SQL are required. FastAPI experience is preferred."}
    created = client.post("/api/job-descriptions", headers=headers, json=job)
    assert created.status_code == 201, created.text
    job_id = created.json()["id"]
    path = f"/api/job-descriptions/{job_id}"
    assert client.get(path, headers=other).status_code == 404
    payload = {"resume_id": resume_id}
    matched = client.post(path + "/match", headers=headers, json=payload)
    assert matched.status_code == 200, matched.text
    assert matched.json()["report"]["match_score"] == 60
    assert matched.json()["report"]["experience_score"] is None
    assert matched.json() == client.post(path + "/match", headers=headers, json=payload).json()
    assert client.post(path + "/match", headers=other, json=payload).status_code == 404
    plan = client.post(path + "/recommendations", headers=headers, json=payload)
    assert plan.status_code == 200, plan.text
    assert plan.json() == client.post(path + "/recommendations", headers=headers, json=payload).json()
    assert fake.requests.count(CareerPlan) == 1
    changed = client.put(path, headers=headers, json={**job, "description": job["description"] + " Automated testing is also required."})
    assert changed.status_code == 200, changed.text
    assert client.post(path + "/recommendations", headers=headers, json=payload).status_code == 409
    assert client.post(path + "/match", headers=headers, json=payload).status_code == 200
    assert fake.requests.count(JobRequirementAnalysis) == 2

    settings = {"mode": "video", "type": "technical", "role": "Python Engineer", "subject": "FastAPI",
                "difficulty": "intermediate", "resume_id": resume_id, "job_description_id": job_id, "question_count": 3,
                "client_request_id": "ecb52ab6-e056-4ee8-a202-ab45f354f5e8"}
    assert client.post("/api/interviews", json=settings, headers=other).status_code == 404
    created = client.post("/api/interviews", json=settings, headers=headers)
    assert created.status_code == 201, created.text
    interview_id = created.json()["id"]
    same = client.post("/api/interviews", json=settings, headers=headers)
    assert same.json()["id"] == interview_id
    assert client.post("/api/interviews", json={**settings, "mode": "voice"}, headers=headers).status_code == 409
    interview_path = f"/api/interviews/{interview_id}"
    started = client.post(interview_path + "/start", headers=headers)
    assert started.status_code == 200, started.text
    assert started.json() == client.post(interview_path + "/start", headers=headers).json()
    assert client.get(interview_path + "/state", headers=other).status_code == 404
    turn_id = started.json()["id"]
    assert client.post(interview_path + "/next-question", headers=headers).status_code == 409
    assert client.post(interview_path + "/answer", headers=headers, json={"question_id": turn_id, "answer_text": " "}).status_code == 422
    answer = {"question_id": turn_id, "answer_text": "Used typed models for request validation."}
    evaluation = client.post(interview_path + "/answer", headers=headers, json=answer)
    assert evaluation.status_code == 200, evaluation.text
    assert evaluation.json() == client.post(interview_path + "/answer", headers=headers, json=answer).json()
    assert fake.evaluations == 1
    assert client.get(interview_path + "/state", headers=headers).json()["turns"][0]["evaluation"]["score"] == 8
    advance = interview_path + f"/next-question?after_question_id={turn_id}"
    advanced = client.post(advance, headers=headers)
    assert advanced.status_code == 200, advanced.text
    assert advanced.json() == client.post(advance, headers=headers).json()
    assert fake.questions == 2
    final = client.post(interview_path + "/complete", headers=headers)
    assert final.status_code == 200, final.text
    assert final.json()["overall_score"] == 8
    assert client.post(interview_path + "/complete", headers=headers).status_code == 200
    metrics = client.get("/api/analytics", headers=headers).json()
    assert metrics["completed_interviews"] == 1 and metrics["average_interview_score"] == 8
    assert len(metrics["matches"]) == 2
    assert client.get("/api/analytics", headers=other).json()["completed_interviews"] == 0


def test_password_reset_and_logout(environment, monkeypatch):
    client, _ = environment
    _, headers = user(environment, "reset@example.com")
    second = login(client, "reset@example.com")
    assert client.post("/api/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/users/me", headers=headers).status_code == 401
    assert client.get("/api/users/me", headers=second).status_code == 200
    codes = {}
    monkeypatch.setattr(auth, "send_password_reset_otp", lambda email, code: codes.update({email: code}))
    email = {"email": "reset@example.com"}
    assert client.post("/api/auth/password-reset", json=email).status_code == 202
    password = "A different password"
    code = codes[email["email"]]
    new_password = {**email, "code": code, "password": password}
    assert client.post("/api/auth/password-reset/confirm", json={**new_password, "code": "123456" if code != "123456" else "654321"}).status_code == 400
    assert client.post("/api/auth/password-reset/confirm", json=new_password).status_code == 200
    assert client.post("/api/auth/password-reset/confirm", json=new_password).status_code == 400
    assert client.get("/api/users/me", headers=second).status_code == 401
    assert login(client, email["email"], password)


def test_practice_and_institution_isolation(environment):
    client, connection = environment
    admin_id, admin = user(environment, "admin@example.com")
    outside_id, outside = user(environment, "outside@example.com")
    _, coordinator = user(environment, "coordinator@example.com")
    _, student = user(environment, "student@example.com")
    org = connection.execute(insert(Institution).values(name="Example College").returning(Institution.id)).scalar_one()
    connection.execute(insert(InstitutionMember).values(institution_id=org, user_id=admin_id, role="admin"))
    other_org = connection.execute(insert(Institution).values(name="Other College").returning(Institution.id)).scalar_one()
    connection.execute(insert(InstitutionMember).values(institution_id=other_org, user_id=outside_id, role="admin"))
    college = f"/api/college/{org}"
    for email, role, account in (("coordinator@example.com", "coordinator", coordinator), ("student@example.com", "student", student)):
        invitation = client.post(college + "/invitations", headers=admin, json={"email": email, "role": role, "department": "Engineering"})
        assert invitation.status_code == 201, invitation.text
        accept = f"/api/college/invitations/{invitation.json()['id']}/accept"
        assert client.post(accept, headers=outside).status_code == 404
        assert client.post(accept, headers=account).status_code == 200
    assert client.get(college, headers=outside).status_code == 404
    assert client.get(f"/api/college/{other_org}", headers=coordinator).status_code == 404
    assert client.post(college + "/invitations", headers=coordinator,
                       json={"email": "outside@example.com", "role": "admin"}).status_code == 422
    assert client.post(college + "/invitations", headers=coordinator,
                       json={"email": "outside@example.com", "role": "student"}).status_code == 403
    assignment_payload = {"title": "Practice SQL", "instructions": "Complete the technical quiz.", "kind": "assessment",
                          "topic": "technical", "department": "Engineering"}
    assert client.post(college + "/assignments", headers=admin, json=assignment_payload).status_code == 403
    assignment = client.post(college + "/assignments", headers=coordinator, json=assignment_payload)
    assert assignment.status_code == 201, assignment.text
    finish = f"{college}/assignments/{assignment.json()['id']}/complete"
    assert client.post(finish, headers=student).status_code == 409
    quiz = client.post("/api/assessments/attempts", headers=student, json={"topic": "technical", "difficulty": "easy"})
    assert quiz.status_code == 201, quiz.text
    api_attempt = f"/api/assessments/attempts/{quiz.json()['id']}"
    assert quiz.json()["results"] is None
    assert all("correct_index" not in item for item in quiz.json()["questions"])
    assert client.get(api_attempt, headers=outside).status_code == 404
    graded = client.post(api_attempt + "/submit", headers=student, json={"answers": [1, 2]})
    assert graded.status_code == 200, graded.text
    assert graded.json()["score"] == 100 and graded.json()["results"][0]["correct_index"] == 1
    assert client.post(finish, headers=student).status_code == 200
    assert client.get(college, headers=coordinator).json()["assignments"][0]["report"] is None

    expired = client.post("/api/assessments/attempts", headers=student, json={"topic": "aptitude", "difficulty": "easy", "duration_seconds": 60})
    assert expired.status_code == 201, expired.text
    expired_id = expired.json()["id"]
    draft = f"/api/assessments/attempts/{expired_id}/draft"
    assert client.patch(draft, headers=student, json={"index": 0, "choice": 2}).status_code == 204
    assert client.get(f"/api/assessments/attempts/{expired_id}", headers=student).json()["selected_answers"] == [2, None]
    connection.execute(update(AssessmentAttempt).where(AssessmentAttempt.id == expired_id).values(
        started_at=datetime.now(timezone.utc) - timedelta(minutes=2),
    ))
    submitted = client.post(f"/api/assessments/attempts/{expired_id}/submit", headers=student, json={"answers": [2, 1]})
    assert submitted.json()["score"] == 50

    code = {"problem_id": "pair-sum", "language": "Python", "code": "return True", "custom_cases": []}
    saved = client.post("/api/coding/submissions", headers=student, json=code)
    assert saved.status_code == 201 and client.get("/api/coding/submissions", headers=outside).json() == []
    assert client.post(f"/api/coding/submissions/{saved.json()['id']}/review", headers=outside).status_code == 404
    roadmap = "/api/roadmaps/Python%20Developer/stages/1"
    assert client.put(roadmap, headers=student, json={"completed": True}).status_code == 200
    assert client.put(roadmap, headers=student, json={"completed": True}).status_code == 200
    application = client.post("/api/applications", headers=student, json={"role": "Engineer", "company": "Example"})
    assert application.status_code == 201, application.text
    assert client.delete(f"/api/applications/{application.json()['id']}", headers=outside).status_code == 404
    metrics = client.get("/api/analytics", headers=student).json()
    assert metrics["coding"]["submissions"] == 1
    assert metrics["roadmaps"] == [{"path": "Python Developer", "completed_stages": 1}]
    assert len(metrics["assessments"]) == 2


def test_provider_fallback_and_cooldown():
    provider = GeminiProvider()
    calls = []

    def limited(**_kwargs):
        calls.append("primary")
        request = httpx.Request("POST", "https://example.com")
        raise httpx.HTTPStatusError("Limited", request=request, response=httpx.Response(429, headers={"Retry-After": "900"}))

    def invalid(**_kwargs):
        calls.append("secondary")
        return {"unexpected": "shape"}

    def fallback(**_kwargs):
        calls.append("fallback")
        return GeneratedQuestion(question_text="Explain bounded provider retries.", question_type="technical")

    provider.providers = [("Gemini", limited), ("Groq", invalid), ("OpenRouter", fallback)]
    assert provider.generate_question("Test").question_text
    assert provider.generate_question("Test").question_text
    assert calls == ["primary", "secondary", "fallback", "secondary", "fallback"]


def test_upload_validation_and_request_limits(environment):
    client, _ = environment
    _, headers = user(environment, "upload@example.com")
    fake = BytesIO()
    with ZipFile(fake, "w") as archive:
        archive.writestr("metadata.txt", "This is not an Office document")
    response = client.post("/api/resumes/upload", headers=headers, files={"file": ("fake.docx", fake.getvalue(), "application/octet-stream")})
    assert response.status_code == 400
    response = client.post("/api/resumes/upload", headers=headers, content=b"a" * (6 * 1024 * 1024 + 1))
    assert response.status_code == 413 and response.headers["x-content-type-options"] == "nosniff"
    for _ in range(16):
        response = client.post("/api/auth/login", json={"email": "invalid"})
    assert response.status_code == 429 and "retry-after" in response.headers


@pytest.mark.parametrize("topic", ASSESSMENTS)
def test_curated_question_shapes(topic):
    for question, options, answer, explanation in ASSESSMENTS[topic]:
        assert ScoredQuestion(text=question, options=options, correct_index=answer, explanation=explanation)


def test_interview_cancellation_and_readiness(environment):
    client, _ = environment
    assert client.get("/health/ready").json() == {"status": "ready"}
    _, headers = user(environment, "cancel@example.com")
    created = client.post("/api/interviews", headers=headers, json={
        "type": "technical", "role": "Developer", "subject": "Python", "difficulty": "beginner", "mode": "voice",
    })
    assert created.status_code == 201
    route = f"/api/interviews/{created.json()['id']}"
    for _ in range(2):
        cancelled = client.post(route + "/cancel", headers=headers)
        assert cancelled.json()["status"] == "cancelled"
    assert client.post(route + "/start", headers=headers).status_code == 409
    assert client.get("/api/analytics", headers=headers).json()["completed_interviews"] == 0
