"""
Who applied to a job and where each person is, inviting someone to interview, and the interviewer's
private feedback page (no login: a signed, expiring, single-use link from the briefing email).
"""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import RequireRole
from app.database.session import get_db
from app.models.enums import AgentRunStatus, ApplicationStage, ApprovalStatus, UserRole
from app.models.models import Application, ApprovalRequest, Job, User
from app.services import interviews as iv_service
from app.services.company import get_company
from app.services.job_boards import SOURCE_LABELS

router = APIRouter(tags=["Hiring"])
public_router = APIRouter(prefix="/public/feedback", tags=["Interviewer feedback (public)"])

Recruiter = RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER])


def _pending_invite(db: Session, application_id: str) -> Optional[ApprovalRequest]:
    from app.agents.team.interviews import _active_scheduler_run
    run = _active_scheduler_run(db, application_id)
    if run is None or run.status != AgentRunStatus.WAITING_APPROVAL:
        return None
    return db.query(ApprovalRequest).filter(ApprovalRequest.agent_run_id == run.id,
                                            ApprovalRequest.status == ApprovalStatus.PENDING).first()


def _person(db: Session, app: Application) -> dict:
    latest = max(app.interviews, key=lambda i: i.scheduled_start, default=None)
    rnd, number, total = iv_service.next_round(db, app)
    pending = _pending_invite(db, app.id)
    return {
        "id": app.id, "candidate_id": app.candidate_id, "name": app.candidate.full_name, "email": app.candidate.email,
        "score": round(app.match_score) if app.match_score is not None else None,
        "stage": app.stage.value, "source": app.source, "source_label": SOURCE_LABELS.get(app.source, app.source),
        "applied_at": app.created_at.isoformat(), "is_new": app.seen_at is None,
        "rounds_total": total, "rounds_passed": len(iv_service.passed_rounds(app)),
        "next_round": rnd.name if rnd else None,
        "invite_pending_approval_id": pending.id if pending else None,
        "interview": None if latest is None else {
            "id": latest.id, "round": latest.round.name if latest.round else "Interview",
            "start": latest.scheduled_start.isoformat(), "when": iv_service.when_text(latest.scheduled_start),
            "status": latest.status.value, "meeting_link": latest.meeting_link,
            "interviewer": latest.interviewer.full_name if latest.interviewer else None,
            "decision": latest.feedback.decision if latest.feedback else None,
            "rating": latest.feedback.rating if latest.feedback else None,
        },
    }


@router.get("/home")
def home(db: Session = Depends(get_db), current_user: User = Depends(Recruiter)):
    """Everything that needs the recruiter today, in one call, for the Home page."""
    from datetime import datetime
    from app.agents.team.advertiser import job_stats, next_check_at
    from app.models.enums import InterviewStatus, JobStatus
    from app.models.models import Interview

    now = datetime.utcnow()
    pending = (db.query(ApprovalRequest).filter(ApprovalRequest.status == ApprovalStatus.PENDING)
               .order_by(ApprovalRequest.created_at.desc()).all())
    new_apps = (db.query(Application).filter(Application.seen_at.is_(None))
                .order_by(Application.created_at.desc()).all())
    upcoming = (db.query(Interview).filter(Interview.status == InterviewStatus.SCHEDULED,
                                           Interview.scheduled_end >= now)
                .order_by(Interview.scheduled_start).limit(5).all())
    overdue = (db.query(Interview).filter(Interview.status == InterviewStatus.SCHEDULED,
                                          Interview.scheduled_end < now).all())
    live = db.query(Job).filter(Job.status == JobStatus.PUBLISHED).order_by(Job.published_at.desc()).all()

    def interview_row(iv):
        return {"id": iv.id, "name": iv.application.candidate.full_name, "job_id": iv.application.job_id,
                "job_title": iv.application.job.title, "round": iv.round.name if iv.round else "Interview",
                "start": iv.scheduled_start.isoformat(), "when": iv_service.when_text(iv.scheduled_start, short=True),
                "interviewer": iv.interviewer.full_name if iv.interviewer else None, "meeting_link": iv.meeting_link}

    jobs = []
    for job in live[:6]:
        s = job_stats(db, job)
        due = next_check_at(job)
        jobs.append({"id": job.id, "title": job.title, "applicants": s["applicants"], "good_matches": s["good_matches"],
                     "interview_target": s["interview_target"], "next_check_on": due.date().isoformat() if due else None})
    return {
        "approvals": {"count": len(pending), "top": [{"id": a.id, "title": a.title} for a in pending[:3]]},
        "new_applicants": {"count": len(new_apps), "top": [
            {"id": a.id, "name": a.candidate.full_name, "job_id": a.job_id, "job_title": a.job.title,
             "score": round(a.match_score) if a.match_score is not None else None,
             "applied_at": a.created_at.isoformat()} for a in new_apps[:4]]},
        "upcoming_interviews": [interview_row(iv) for iv in upcoming],
        "feedback_waiting": [interview_row(iv) for iv in overdue[:4]],
        "live_jobs": {"count": len(live), "top": jobs},
    }


@router.get("/jobs/{job_id}/applicants")
def list_applicants(job_id: str, db: Session = Depends(get_db), current_user: User = Depends(Recruiter)):
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    apps = sorted(job.applications, key=lambda a: (-(a.match_score or 0), a.created_at))
    people = [_person(db, a) for a in apps]
    from datetime import datetime
    for a in apps:  # the recruiter has now seen them; the "New" badge shows this one last time
        a.seen_at = a.seen_at or datetime.utcnow()
    db.commit()  # also keeps default rounds job_rounds() may have added to an older job
    return {"job_id": job.id, "rounds": [r.name for r in iv_service.job_rounds(db, job)], "people": people}


@router.post("/applications/{application_id}/invite")
def invite_to_interview(application_id: str, db: Session = Depends(get_db), current_user: User = Depends(Recruiter)):
    """Ask the Interview scheduler to set up this person's next round. It asks you to confirm the time."""
    from app.agents.team.interviews import request_interview

    app = db.get(Application, application_id)
    if app is None:
        raise HTTPException(status_code=404, detail="Application not found")
    if app.stage == ApplicationStage.REJECTED:
        raise HTTPException(status_code=400, detail=f"{app.candidate.full_name} is no longer in the running.")
    run = request_interview(db, application_id)
    approval = _pending_invite(db, application_id)
    return {"run_id": run.id, "status": run.status.value, "summary": run.summary,
            "approval_id": approval.id if approval else None}


# ---- interviewer feedback (public, no login) -------------------------------------------------------

PROBLEMS = {
    "invalid": (404, "This feedback link isn't valid. Please use the button in your briefing email."),
    "expired": (410, "This feedback link has expired. Please ask the recruiter for a new one."),
    "cancelled": (410, "This interview was cancelled, so there's nothing to fill in."),
    "used": (409, "Thank you! Feedback for this interview has already been submitted."),
}


def _open(db: Session, token: str):
    interview, problem = iv_service.read_feedback_token(db, token)
    if problem:
        code, message = PROBLEMS[problem]
        raise HTTPException(status_code=code, detail=message)
    return interview


@public_router.get("/{token}")
def feedback_form(token: str, db: Session = Depends(get_db)):
    interview = _open(db, token)
    app = interview.application
    number, total = iv_service.round_position(db, interview)
    company = get_company(db)
    return {
        "company": {"name": company.name, "logo_url": company.logo_url},
        "candidate_name": app.candidate.full_name, "job_title": app.job.title,
        "round": interview.round.name if interview.round else "Interview", "round_number": number,
        "rounds_total": total, "is_final_round": number >= total,
        "when": iv_service.when_text(interview.scheduled_start), "meeting_link": interview.meeting_link,
        "interviewer_first_name": iv_service.first_name(interview.interviewer.full_name) if interview.interviewer else None,
        "brief": iv_service.candidate_brief(db, app),
    }


class FeedbackIn(BaseModel):
    decision: Literal["selected", "not_selected"]
    rating: int = Field(ge=1, le=5)
    strengths: str = Field("", max_length=2000)
    concerns: str = Field("", max_length=2000)
    notes: str = Field("", max_length=2000)


@public_router.post("/{token}")
def submit_feedback(token: str, body: FeedbackIn, db: Session = Depends(get_db)):
    from app.agents.team.interviews import submit_feedback as save
    interview = _open(db, token)
    name = interview.application.candidate.first_name if hasattr(interview.application.candidate, "first_name") else \
        iv_service.first_name(interview.application.candidate.full_name)
    save(db, interview, body.decision, body.rating, body.strengths.strip(), body.concerns.strip(), body.notes.strip())
    return {"ok": True, "message": f"We'll take it from here and let {name} know."}
