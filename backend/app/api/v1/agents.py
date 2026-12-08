"""Read-only view of what the AI agents did: their runs and each run's plain-language diary."""
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.agents.engine import AGENTS
from app.core.config import settings
from app.core.deps import RequireRole, get_current_user
from app.core.llm import get_llm
from app.database.session import get_db
from app.models.enums import ApprovalStatus, UserRole
from app.models.models import AgentRun, AgentStep, ApprovalRequest, User

router = APIRouter(prefix="/agents", tags=["Agents"])


class AgentStepOut(BaseModel):
    index: int
    kind: str
    text: str
    tool_name: Optional[str] = None
    tool_input: Optional[Dict[str, Any]] = None
    tool_output: Optional[Dict[str, Any]] = None
    duration_ms: Optional[int] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AgentRunOut(BaseModel):
    id: str
    agent: str
    agent_label: str
    trigger: str
    goal: str
    status: str
    mode: str
    job_id: Optional[str] = None
    summary: Optional[str] = None
    error: Optional[str] = None
    created_at: datetime
    finished_at: Optional[datetime] = None
    step_count: int = 0
    waiting_approval_id: Optional[str] = None
    last_step: Optional[str] = None


class AgentRunDetail(AgentRunOut):
    steps: List[AgentStepOut] = []


def _label(agent: str) -> str:
    spec = AGENTS.get(agent)
    return spec.label if spec else agent.replace("_", " ").capitalize()


def _run_out(db: Session, run: AgentRun, cls=AgentRunOut, **extra) -> Any:
    waiting = (db.query(ApprovalRequest.id)
               .filter(ApprovalRequest.agent_run_id == run.id, ApprovalRequest.status == ApprovalStatus.PENDING)
               .scalar())
    last = (db.query(AgentStep.text).filter(AgentStep.run_id == run.id)
            .order_by(AgentStep.index.desc()).limit(1).scalar())
    return cls(
        id=run.id, agent=run.agent, agent_label=_label(run.agent), trigger=run.trigger, goal=run.goal,
        status=run.status.value if hasattr(run.status, "value") else str(run.status), mode=run.mode or "rules",
        job_id=run.job_id, summary=run.summary, error=run.error, created_at=run.created_at,
        finished_at=run.finished_at,
        step_count=db.query(AgentStep).filter(AgentStep.run_id == run.id).count(),
        waiting_approval_id=waiting, last_step=last, **extra,
    )


@router.get("/status")
def agent_status(current_user: User = Depends(get_current_user)):
    """Which brain the agents are using right now, in words a recruiter understands."""
    llm = get_llm()
    email_ready = bool(settings.SMTP_HOST and settings.SMTP_USERNAME and settings.SMTP_PASSWORD)
    return {
        "ai_mode": "llm" if llm.available else "rules",
        "ai_provider": llm.provider if llm.available else None,
        "ai_model": llm.model if llm.available else None,
        "ai_message": (f"Agents are thinking with {llm.provider.capitalize()} ({llm.model})." if llm.available
                       else "Your AI helpers are using simple built-in rules for now. "
                             "Add an AI key (GROQ_API_KEY in .env) to make them smarter."),
        "email_mode": "smtp" if email_ready else "preview",
        "email_message": ("Emails are really sent." if email_ready
                          else "Emails are saved as previews and not sent yet. "
                             "Add email details (SMTP in .env) to send them for real."),
    }


@router.get("")
def list_agents(current_user: User = Depends(get_current_user)):
    return [
        {"name": s.name, "label": s.label,
         "tools": [{"name": t.name, "description": t.description, "needs_approval": t.gated} for t in s.tools]}
        for s in AGENTS.values()
    ]


@router.get("/runs", response_model=List[AgentRunOut])
def list_runs(
    job_id: Optional[str] = None,
    agent: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(AgentRun)
    if job_id:
        q = q.filter(AgentRun.job_id == job_id)
    if agent:
        q = q.filter(AgentRun.agent == agent)
    return [_run_out(db, r) for r in q.order_by(AgentRun.created_at.desc()).limit(limit).all()]


@router.get("/runs/{run_id}", response_model=AgentRunDetail)
def get_run(run_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="We couldn't find that agent activity")
    steps = [AgentStepOut.model_validate(s) for s in run.steps]
    return _run_out(db, run, AgentRunDetail, steps=steps)


@router.post("/checks/run")
def run_checks_now(db: Session = Depends(get_db),
                   current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))):
    """Run everything that is due now (check days, deadlines, reminders) instead of waiting for the timer."""
    from app.agents.scheduler import run_due_checks
    started = run_due_checks(db)
    total = sum(len(v) for v in started.values())
    return {"started": started, "message": "Nothing is due right now." if total == 0 else
            f"Started {total} check{'s' if total != 1 else ''}. See AI team activity for what happened."}
