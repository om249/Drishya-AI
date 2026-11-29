from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import CurrentUser
from app.api.routes.dashboard import get_dashboard
from app.api.routes.resume_matching import source_fingerprint
from app.database.connection import get_db
from app.models.interview import Interview
from app.models.job_description import JobDescription
from app.models.practice import AssessmentAttempt, CodingSubmission, JobApplication, RoadmapProgress
from app.models.resume import ResumeProfile
from app.models.resume_job_matches import ResumeJobMatch, ResumeMatchSnapshot

router = APIRouter(prefix="/analytics", tags=["Analytics"])
DbSession = Annotated[Session, Depends(get_db)]


@router.get("")
def analytics(current_user: CurrentUser, db: DbSession):
    user_id = current_user.id
    dashboard = get_dashboard(current_user, db)
    interview_rows = db.execute(select(Interview.difficulty, func.count()).where(
        Interview.user_id == user_id, Interview.status == "completed",
    ).group_by(Interview.difficulty)).all()
    assessment_rows = db.execute(select(
        AssessmentAttempt.topic, func.count(), func.avg(AssessmentAttempt.score),
    ).where(
        AssessmentAttempt.user_id == user_id, AssessmentAttempt.submitted_at.is_not(None),
    ).group_by(AssessmentAttempt.topic)).all()
    coding_count, coding_problems = db.execute(select(
        func.count(), func.count(func.distinct(CodingSubmission.problem_id)),
    ).where(CodingSubmission.user_id == user_id)).one()
    roadmaps = db.execute(select(RoadmapProgress.path, func.count()).where(
        RoadmapProgress.user_id == user_id,
    ).group_by(RoadmapProgress.path)).all()
    matches = db.scalars(select(ResumeMatchSnapshot).where(
        ResumeMatchSnapshot.user_id == user_id,
    ).order_by(ResumeMatchSnapshot.matched_at.desc(), ResumeMatchSnapshot.id.desc()).limit(15)).all()
    activity = [
        {"label": f"Completed {item.subject} interview", "at": item.completed_at}
        for item in dashboard.interview_history if item.completed_at
    ]
    for model, date_column, label in (
        (AssessmentAttempt, AssessmentAttempt.submitted_at, "Finished an assessment"),
        (CodingSubmission, CodingSubmission.created_at, "Saved a coding submission"),
        (RoadmapProgress, RoadmapProgress.completed_at, "Completed a roadmap stage"),
        (JobApplication, JobApplication.updated_at, "Updated a job application"),
    ):
        dates = db.scalars(select(date_column).where(
            model.user_id == user_id, date_column.is_not(None),
        ).order_by(date_column.desc()).limit(8))
        activity.extend({"label": label, "at": when} for when in dates)
    activity.extend({"label": "Generated a resume match", "at": match.matched_at} for match in matches[:8])
    next_steps = list(dashboard.recommendations)
    if not next_steps and assessment_rows:
        weakest = min(assessment_rows, key=lambda item: item[2])
        next_steps.append(f"Review your {weakest[0].replace('-', ' ')} assessment explanations.")
    if not next_steps and not activity:
        next_steps.append("Complete a Nova interview to establish a practice baseline.")
    average_score = db.scalar(select(func.avg(Interview.overall_score)).where(
        Interview.user_id == user_id, Interview.status == "completed",
    ))
    return {
        **dashboard.model_dump(),
        "average_interview_score": round(float(average_score), 2) if average_score is not None else None,
        "difficulty_distribution": dict(interview_rows),
        "assessments": [{"topic": topic, "attempts": total, "average": round(float(score), 1)} for topic, total, score in assessment_rows],
        "coding": {"submissions": coding_count, "problems_practiced": coding_problems},
        "roadmaps": [{"path": path, "completed_stages": count} for path, count in roadmaps],
        "matches": [{"job": row.job_title, "score": row.score, "at": row.matched_at} for row in matches],
        "recent_activity": sorted(activity, key=lambda item: item["at"], reverse=True)[:10],
        "next_steps": next_steps,
    }


@router.get("/learning-focus")
def learning_focus(current_user: CurrentUser, db: DbSession):
    dashboard = get_dashboard(current_user, db)
    rows = db.execute(select(ResumeJobMatch, ResumeProfile, JobDescription)
        .join(ResumeProfile, ResumeProfile.id == ResumeJobMatch.resume_id)
        .join(JobDescription, JobDescription.id == ResumeJobMatch.job_description_id)
        .where(
            ResumeJobMatch.user_id == current_user.id,
            ResumeProfile.user_id == current_user.id,
            JobDescription.user_id == current_user.id,
        )
        .order_by(ResumeJobMatch.matched_at.desc()).limit(10))
    for match, resume, job in rows:
        report = match.report_json
        if report.get("_source") != source_fingerprint(resume, job):
            continue
        return {
            "target": job.title,
            "learning_plan": report.get("_career_plan", {}).get("learning_plan", []),
            "resume_gaps": [item["skill"] for item in report.get("missing_skills", [])][:8],
            "interview_suggestions": dashboard.recommendations,
            "portfolio_projects": report.get("_career_plan", {}).get("portfolio_projects", []),
            "resume_improvements": report.get("_career_plan", {}).get("resume_improvements", []),
        }
    return {"interview_suggestions": dashboard.recommendations, "learning_plan": [], "resume_gaps": []}
