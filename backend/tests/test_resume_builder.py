from io import BytesIO

from docx import Document
import pytest

from test_workflows import environment, pg_engine, user

from app.api.routes import resume_builder
from app.schemas.resume_builder import WritingResult


def test_private_draft_history_and_word_exports(environment):
    client, _ = environment
    _, owner = user(environment, "builder@example.com")
    _, stranger = user(environment, "stranger@example.com")
    base = "/api/resume-builder"
    target = {"title": "Python Engineer", "description": "Build FastAPI services with Python, SQL, and automated tests."}
    job = client.post("/api/job-descriptions", headers=owner, json=target).json()
    assert client.post(base, headers=stranger, json={"title": "Targeted", "job_id": job["id"]}).status_code == 404
    created = client.post(base, headers=owner, json={"title": "Targeted", "job_id": job["id"], "seed_profile": True})
    assert created.status_code == 201, created.text
    draft = created.json()
    assert draft["job"]["description"] == target["description"]
    content = draft["content"]
    contact = content["contact"]
    assert contact["email"] == "builder@example.com"
    contact.update(name="Álvaro García", links=[{"label": "Portfolio", "url": "https://example.com/work"}])
    entry = content["sections"][0]["entries"][0]
    entry["text"] = "Built a Python inventory service using FastAPI and set up 25 automated tests."
    hidden = content["sections"][1]
    hidden["entries"][0]["text"] = "Private hidden entry"
    hidden["hidden"] = True
    path = f'{base}/{draft["id"]}'
    payload = {"title": "Revised résumé", "content": content, "revision": 1, "checkpoint": True}
    for suffix in ("", "/docx", "/versions"):
        assert client.get(path + suffix, headers=stranger).status_code == 404
    assert client.get(base, headers=stranger).json()["items"] == []
    assert client.put(path, headers=stranger, json=payload).status_code == 404
    updated = client.put(path, headers=owner, json=payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["revision"] == 2
    assert client.put(path, headers=owner, json=payload).status_code == 409
    versions = client.get(path + "/versions", headers=owner).json()
    assert [version["revision"] for version in versions] == [2, 1]

    for template in ("classic", "modern", "executive", "minimalist", "technical", "contemporary"):
        content["formatting"].update(template=template, paper="Letter")
        updated = client.put(path, headers=owner, json={**payload, "checkpoint": False, "revision": updated.json()["revision"]})
        assert updated.status_code == 200, updated.text
        exported = client.get(path + "/docx", headers=owner)
        assert exported.status_code == 200
        document = Document(BytesIO(exported.content))
        paragraphs = " ".join(paragraph.text for paragraph in document.paragraphs)
        assert "Álvaro García" in paragraphs and entry["text"] in paragraphs
        assert "Private hidden entry" not in paragraphs
        assert document.sections[0].page_width.inches == pytest.approx(8.5)
        assert any(rel.target_ref == "https://example.com/work" for rel in document.part.rels.values())

    checkpoint = client.get(path + f'/docx?version_id={versions[-1]["id"]}', headers=owner)
    assert checkpoint.status_code == 200
    assert entry["text"] not in " ".join(p.text for p in Document(BytesIO(checkpoint.content)).paragraphs)
    assert client.get(path + f'/docx?version_id={versions[-1]["id"]}', headers=stranger).status_code == 404

    uploaded = client.post("/api/resumes/upload", headers=owner, files={
        "file": ("Builder copy.docx", exported.content, exported.headers["content-type"]),
    })
    assert uploaded.status_code == 201, uploaded.text
    resume_id = uploaded.json()["resume"]["id"]
    assert client.get(f"{base}/import/{resume_id}", headers=stranger).status_code == 404
    imported = client.get(f"{base}/import/{resume_id}", headers=owner)
    assert imported.status_code == 200 and "Álvaro García" in imported.text

    restored = client.post(path + f'/versions/{versions[-1]["id"]}/restore', headers=owner, json={
        "revision": updated.json()["revision"],
    })
    assert restored.status_code == 200 and restored.json()["title"] == "Targeted"
    duplicate = client.post(path + "/duplicate", headers=owner)
    assert duplicate.status_code == 201 and duplicate.json()["id"] != draft["id"]
    revision = restored.json()["revision"]
    assert client.delete(path + f"?revision={revision}", headers=owner).status_code == 409
    archived = client.put(path + "/archive", headers=owner, json={"revision": revision})
    assert archived.status_code == 200 and archived.json()["archived_at"]
    assert client.get(base + "?archived=true", headers=owner).json()["items"][0]["id"] == draft["id"]
    assert client.delete(path + f'?revision={archived.json()["revision"]}', headers=owner).status_code == 204
    assert client.get(path, headers=owner).status_code == 404


def test_import_and_writing_review(environment, monkeypatch):
    client, _ = environment
    _, owner = user(environment, "importer@example.com")
    base = "/api/resume-builder"
    text = "Built a Python service using FastAPI and set up 25 automated tests."
    result = client.post(base + "/import", headers=owner, files={
        "file": ("resume.txt", f"Summary\n{text}\nSkills\nPython\nFastAPI", "text/plain"),
    })
    assert result.status_code == 200, result.text
    content = result.json()["content"]
    assert [section["kind"] for section in content["sections"]] == ["summary", "technical-skills"]
    for filename, value in (("resume.pdf", b"invalid"), ("resume.txt", b"   "), ("resume.txt", b"\xFF")):
        assert client.post(base + "/import", headers=owner, files={"file": (filename, value)}).status_code == 422
    job = client.post(base + "/job-document", headers=owner, files={"file": ("job.txt", text, "text/plain")})
    assert job.status_code == 200 and job.json()["description"] == text
    draft = client.post(base, headers=owner, json={"title": "Imported", "content": content}).json()
    content["contact"]["links"] = [{"url": "javascript:alert(1)"}]
    assert client.post(base, headers=owner, json={"title": "Invalid", "content": content}).status_code == 422

    class Writer:
        suggestion = "Using FastAPI, Built a Python service and set up 25 automated tests."

        def generate_structured(self, prompt, schema):
            assert "importer@example.com" not in prompt and schema is WritingResult
            return WritingResult(suggestion=self.suggestion)

    writer = Writer()
    monkeypatch.setattr(resume_builder, "get_ai_provider", lambda: writer)
    path = f'{base}/{draft["id"]}'
    writing = {"text": text, "intent": "clarity"}
    assert client.post(path + "/writing", headers=owner, json=writing).status_code == 200
    writer.suggestion = "Built 250 tests and managed Acme."
    assert client.post(path + "/writing", headers=owner, json=writing).status_code == 422
    assert client.get(path, headers=owner).json()["content"]["sections"][0]["entries"][0]["text"] == text
