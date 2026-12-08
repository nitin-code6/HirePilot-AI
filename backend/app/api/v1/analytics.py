from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Tuple

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.database.session import get_db
from app.models.enums import ApplicationStage, InterviewStatus, JobStatus
from app.models.models import Application, Candidate, Interview, Job

router = APIRouter(prefix="/analytics", tags=["Analytics"])

# Stages at or beyond each funnel step (rejected applications count only as "applied")
SCREENED_OR_LATER = {
    ApplicationStage.SCREENED, ApplicationStage.SHORTLISTED, ApplicationStage.INTERVIEW_SCHEDULED,
    ApplicationStage.OFFER_EXTENDED, ApplicationStage.HIRED,
}
SHORTLISTED_OR_LATER = {
    ApplicationStage.SHORTLISTED, ApplicationStage.INTERVIEW_SCHEDULED,
    ApplicationStage.OFFER_EXTENDED, ApplicationStage.HIRED,
}


def last_n_months(now: datetime, n: int = 6) -> List[Tuple[int, int]]:
    """(year, month) pairs for the last n calendar months, oldest first, including now's month."""
    months = []
    year, month = now.year, now.month
    for _ in range(n):
        months.append((year, month))
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return list(reversed(months))


def build_trends(now: datetime, application_dates: Iterable[datetime], interview_dates: Iterable[datetime],
                 hire_dates: Iterable[datetime], n: int = 6) -> List[Dict[str, Any]]:
    months = last_n_months(now, n)
    buckets = {ym: {"applications": 0, "interviews": 0, "hires": 0} for ym in months}
    for key, dates in (("applications", application_dates), ("interviews", interview_dates), ("hires", hire_dates)):
        for d in dates:
            if d is not None and (d.year, d.month) in buckets:
                buckets[(d.year, d.month)][key] += 1
    return [
        {"month": datetime(y, m, 1).strftime("%b"), "year": y, **buckets[(y, m)]}
        for (y, m) in months
    ]


def rate(part: int, whole: int) -> Optional[float]:
    return round(part / whole * 100, 1) if whole else None


@router.get("/overview")
def get_analytics_overview(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    now = datetime.utcnow()
    applications = db.query(
        Application.candidate_id, Application.stage, Application.created_at, Application.updated_at
    ).all()
    total_applications = len(applications)
    shortlisted = sum(1 for a in applications if a.stage in SHORTLISTED_OR_LATER)
    shortlisted_candidates = len({a.candidate_id for a in applications if a.stage in SHORTLISTED_OR_LATER})

    hire_durations = [
        (a.updated_at - a.created_at).total_seconds() / 86400
        for a in applications
        if a.stage == ApplicationStage.HIRED and a.updated_at and a.created_at
    ]
    avg_time_to_hire = round(sum(hire_durations) / len(hire_durations), 1) if hire_durations else None

    upcoming_interviews = db.query(Interview).filter(
        Interview.status == InterviewStatus.SCHEDULED,
        Interview.scheduled_start >= now,
    ).count()

    return {
        "active_jobs": db.query(Job).filter(Job.status == JobStatus.PUBLISHED).count(),
        "total_jobs": db.query(Job).count(),
        "total_candidates": db.query(Candidate).count(),
        "total_applications": total_applications,
        "shortlisted_applications": shortlisted,
        "shortlisted_candidates": shortlisted_candidates,
        "interviews_scheduled": db.query(Interview).count(),
        "upcoming_interviews": upcoming_interviews,
        "shortlisted_rate": rate(shortlisted, total_applications),
        "hired_count": len(hire_durations),
        "avg_time_to_hire_days": avg_time_to_hire,
    }


@router.get("/funnel")
def get_recruitment_funnel(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    stages = [a.stage for a in db.query(Application.stage).all()]
    return [
        {"stage": "Applied", "count": len(stages)},
        {"stage": "Screened", "count": sum(1 for s in stages if s in SCREENED_OR_LATER)},
        {"stage": "Shortlisted", "count": sum(1 for s in stages if s in SHORTLISTED_OR_LATER)},
        {"stage": "Interview", "count": db.query(Interview).count()},
        {"stage": "Hired", "count": sum(1 for s in stages if s == ApplicationStage.HIRED)},
    ]


@router.get("/trends")
def get_recruitment_trends(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    apps = db.query(Application.stage, Application.created_at, Application.updated_at).all()
    interviews = db.query(Interview.scheduled_start).all()
    return build_trends(
        datetime.utcnow(),
        application_dates=[a.created_at for a in apps],
        interview_dates=[i.scheduled_start for i in interviews],
        hire_dates=[a.updated_at for a in apps if a.stage == ApplicationStage.HIRED],
    )
