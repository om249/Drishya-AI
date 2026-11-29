from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from typing import Annotated


class AnswerSubmit(BaseModel):
    question_id: int = Field(gt=0)
    answer_text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)]


class AnswerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question_id: int
    score: int
    technical_accuracy: int
    relevance: int
    completeness: int
    clarity: int
    strengths: list[str]
    weaknesses: list[str]
    missing_concepts: list[str]
    improvement_suggestions: list[str]
    feedback: str
    created_at: datetime
