from test_workflows import environment, pg_engine, user

from app.api.routes import interviews
from app.schemas.nova import Clarification, Evaluation, GeneratedQuestion


class LiveProvider:
    def __init__(self):
        self.clarifications = 0

    def generate_question(self, prompt):
        assert "Interviewer style:" in prompt
        return GeneratedQuestion(question_text="How would you test error handling in a Python API?", question_type="technical")

    def generate_structured(self, prompt, schema):
        assert schema is Clarification
        assert "Do not supply an answer" in prompt
        self.clarifications += 1
        return Clarification(text="Describe how you would check that the API handles an error as expected.")

    def evaluate_answer(self, _prompt):
        return Evaluation(score=7, technical_accuracy=7, relevance=8, completeness=6, clarity=7, feedback="Include a concrete assertion.")


def test_live_interview_personality_clarification_and_transcript(environment, monkeypatch):
    client, _ = environment
    _, owner = user(environment, "live@example.com")
    _, other = user(environment, "other-live@example.com")
    provider = LiveProvider()
    monkeypatch.setattr(interviews.interview_service, "provider", provider)
    payload = {"type": "technical", "mode": "voice", "role": "Developer", "subject": "Python", "difficulty": "beginner"}
    assert client.post("/api/interviews", headers=owner, json={**payload, "personality": "unknown"}).status_code == 422
    response = client.post("/api/interviews", headers=owner, json={**payload, "personality": "mentor"})
    assert response.status_code == 201, response.text
    path = f'/api/interviews/{response.json()["id"]}'
    assert response.json()["personality"] == "mentor"
    started = client.post(path + "/start", headers=owner)
    assert started.status_code == 200, started.text
    question = started.json()
    clarification = path + f'/questions/{question["id"]}/clarification'
    assert client.post(clarification, headers=other).status_code == 404
    assert client.post(path + "/questions/99999/clarification", headers=owner).status_code == 404
    for _ in range(2):
        result = client.post(clarification, headers=owner)
        assert result.status_code == 200, result.text
        assert "API handles an error" in result.json()["text"]
    assert provider.clarifications == 1
    answer = "I would test the response status and error body."
    result = client.post(path + "/answer", headers=owner, json={"question_id": question["id"], "answer_text": answer})
    assert result.status_code == 200, result.text
    assert "answer_text" not in result.json()
    assert client.get(path + "/state", headers=other).status_code == 404
    state = client.get(path + "/state", headers=owner).json()
    assert state["interview"]["personality"] == "mentor"
    assert state["turns"][0]["answer_text"] == answer
    assert state["turns"][0]["question"]["clarification"] is not None

    fallback = client.post("/api/interviews", headers=owner, json={**payload, "mode": "written"})
    assert fallback.json()["personality"] == "professional"
