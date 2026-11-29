from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator

def to_utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


UTCDateTime = Annotated[datetime, AfterValidator(to_utc)]
Difficulty = Literal["easy", "medium", "hard"]
AssessmentTopic = Literal["technical", "aptitude", "logical-reasoning", "programming-fundamentals"]
Language = Literal["Python", "Java", "C", "C++", "JavaScript"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
AnswerIndex = Annotated[int, Field(ge=0, le=3, strict=True)]
APPLICATION_CHECKLIST = ("Review job requirements", "Tailor resume", "Prepare project examples", "Practice for interview")


class QuizQuestion(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=800)]
    options: list[ShortText] = Field(min_length=4, max_length=4)


class ScoredQuestion(QuizQuestion):
    correct_index: AnswerIndex
    explanation: str = Field(min_length=4, max_length=700)

    @model_validator(mode="after")
    def require_distinct_options(self):
        if len({item.casefold() for item in self.options}) != len(self.options):
            raise ValueError("Choices must be unique")
        return self


class GeneratedAssessment(BaseModel):
    questions: list[ScoredQuestion] = Field(min_length=5, max_length=5)

    @model_validator(mode="after")
    def require_distinct_questions(self):
        if len({item.text.casefold() for item in self.questions}) != len(self.questions):
            raise ValueError("Questions must be unique")
        return self


class AssessmentStart(BaseModel):
    topic: AssessmentTopic
    difficulty: Difficulty
    source: Literal["curated", "nova"] = "curated"
    duration_seconds: int = Field(default=300, ge=60, le=1800)


class AssessmentSubmit(BaseModel):
    answers: list[AnswerIndex | None] = Field(min_length=1, max_length=5)


class AssessmentDraft(BaseModel):
    index: int = Field(ge=0, le=4)
    choice: AnswerIndex | None


class AssessmentState(BaseModel):
    id: int
    topic: AssessmentTopic
    difficulty: Difficulty
    started_at: AwareDatetime
    deadline: AwareDatetime
    questions: list[QuizQuestion]
    submitted_at: AwareDatetime | None
    score: int | None
    selected_answers: list[int | None] | None = None
    results: list[ScoredQuestion] | None = None
    next_step: str | None = None


class CodingCase(BaseModel):
    input: str = Field(max_length=2000)
    expected_output: str = Field(max_length=2000)


class CodingDraft(BaseModel):
    problem_id: str = Field(max_length=50)
    language: Language
    code: Annotated[str, StringConstraints(min_length=1, max_length=16000)]
    custom_cases: list[CodingCase] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def require_code(self):
        if not self.code.strip():
            raise ValueError("Enter code before saving")
        return self


class CodeReview(BaseModel):
    explanation: str = Field(min_length=1, max_length=2000)
    complexity: str = Field(min_length=1, max_length=600)
    improvement_suggestions: list[ShortText] = Field(max_length=6)


class CodingRecord(CodingDraft):
    model_config = ConfigDict(from_attributes=True)
    id: int
    review: CodeReview | None
    created_at: UTCDateTime


class RoadmapUpdate(BaseModel):
    completed: bool


class ApplicationCreate(BaseModel):
    role: ShortText
    company: ShortText
    status: Literal["saved", "applied", "interviewing", "offer", "closed"] = "saved"
    job_description_id: int | None = Field(default=None, gt=0)
    next_interview_at: AwareDatetime | None = None
    notes: str = Field(default="", max_length=3000)
    checklist: list[str] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def validate_checklist(self):
        if set(self.checklist) - set(APPLICATION_CHECKLIST) or len(set(self.checklist)) != len(self.checklist):
            raise ValueError("Select valid, distinct checklist items")
        return self


class ApplicationRecord(ApplicationCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    updated_at: UTCDateTime
