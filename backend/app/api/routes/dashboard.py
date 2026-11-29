from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser
from app.database.connection import get_db
from app.models.answer import Answer
from app.models.interview import Interview
from app.models.question import Question
from app.schemas.dashboard import DashboardResponse, InterviewHistoryItem, TopicPerformance

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("", response_model=DashboardResponse)
def get_dashboard(current_user: CurrentUser, db: Session = Depends(get_db)) -> DashboardResponse:
    completed_filter = (
        Interview.user_id == current_user.id, Interview.status == "completed",
    )
    completed_count, average_score = db.execute(select(
        func.count(), func.avg(Interview.overall_score),
    ).where(*completed_filter)).one()
    recent = db.scalars(select(Interview).where(*completed_filter)
        .order_by(Interview.completed_at.desc(), Interview.id.desc()).limit(10)).all()
    answers = (
        select(Interview.subject, Answer.id, Answer.score, Answer.strengths, Answer.weaknesses, Answer.missing_concepts)
        .join(Question, Question.interview_id == Interview.id)
        .join(Answer, Answer.question_id == Question.id)
        .where(*completed_filter)
        .subquery()
    )
    topic_totals = db.execute(select(answers.c.subject, func.avg(answers.c.score), func.count())
        .group_by(answers.c.subject)).all()
    feedback = db.execute(select(answers.c.strengths, answers.c.weaknesses, answers.c.missing_concepts)
        .order_by(answers.c.id.desc()).limit(1000))
    strengths, weaknesses, missing = Counter(), Counter(), Counter()
    for good, improve, concepts in feedback:
        strengths.update(good)
        weaknesses.update(improve)
        missing.update(concepts)
    readiness = round(float(average_score) * 10) if average_score is not None else 0
    topics = [
        TopicPerformance(topic=topic, score=round(float(average) * 10), attempts=count)
        for topic, average, count in topic_totals
    ]
    topics.sort(key=lambda item: item.score)
    weakest_topics = [item.topic for item in topics[:3] if item.score < 70]
    recommendations = [f"Practice {topic} through another focused interview." for topic in weakest_topics]
    recommendations.extend(f"Review: {concept}." for concept, _ in missing.most_common(3) if concept)
    if not recommendations and completed_count:
        recommendations.append("Maintain momentum with a higher-difficulty practice interview.")
    return DashboardResponse(
        display_name=current_user.name,
        overall_readiness=readiness,
        completed_interviews=completed_count,
        interview_history=[InterviewHistoryItem.model_validate(item, from_attributes=True) for item in recent],
        topic_performance=topics,
        strengths=[item for item, _ in strengths.most_common(5)],
        weaknesses=[item for item, _ in weaknesses.most_common(5)],
        recommendations=recommendations[:5],
    )
