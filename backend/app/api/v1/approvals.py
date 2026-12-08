from datetime import datetime
from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database.session import get_db
from app.models.models import ApprovalRequest, User, Job, Interview, Application, EmailLog, AuditLog
from app.models.enums import ApprovalStatus, ApprovalActionType, JobStatus, UserRole, InterviewStatus
from app.schemas.recruitment import ApprovalResponse, ApprovalReviewRequest
from app.integrations.providers import EmailService, CalendarService
from app.core.deps import get_current_user, RequireRole
from app.agents import engine as agent_engine

router = APIRouter(prefix="/approvals", tags=["Approvals"])

# The recruiter is the one person in the loop for this single-company setup, so they can decide too.
DECIDERS = [UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]


def _decide_agent_approval(db: Session, approval: ApprovalRequest, user: User, approved: bool,
                           edits: Optional[dict], reason: Optional[str]) -> ApprovalRequest:
    """An approval filed by an agent: record the decision, then let the agent run (or skip) the tool and carry on."""
    approval.status = ApprovalStatus.APPROVED if approved else ApprovalStatus.REJECTED
    approval.reviewer_id = user.id
    approval.reviewed_at = datetime.utcnow()
    if not approved:
        approval.rejection_reason = reason or "Declined by the recruiter"
        approval.execution_status = "rejected"
    db.add(AuditLog(user_id=user.id, action="APPROVE_REQUEST" if approved else "REJECT_REQUEST",
                    entity_type="APPROVAL_REQUEST", entity_id=approval.id,
                    details={"agent_run_id": approval.agent_run_id, "tool": approval.tool_name,
                             "edits": edits or {}, "reason": reason}))
    db.commit()

    run = agent_engine.engine.resume(db, approval.agent_run_id, approved=approved, edits=edits, note=reason)

    db.refresh(approval)
    if approved and run is not None:
        step = next((s for s in reversed(run.steps) if s.tool_name == approval.tool_name
                     and s.kind in ("approved", "error")), None)
        output = (step.tool_output if step else None) or {}
        approval.result_log = output
        approval.execution_status = "completed" if output.get("ok", True) and step and step.kind == "approved" else "failed"
        approval.human_result = step.text if step else None
        approval.executed_at = datetime.utcnow()
        db.commit()
        db.refresh(approval)
    return approval

@router.get("", response_model=List[ApprovalResponse])
def list_approvals(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(ApprovalRequest).order_by(ApprovalRequest.created_at.desc()).all()

@router.post("/{approval_id}/approve", response_model=ApprovalResponse)
def approve_request(
    approval_id: str,
    req: Optional[ApprovalReviewRequest] = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole(DECIDERS))
):
    approval = db.query(ApprovalRequest).filter(ApprovalRequest.id == approval_id).first()
    if not approval:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if approval.status != ApprovalStatus.PENDING:
        raise HTTPException(status_code=400, detail="This has already been decided")

    if approval.agent_run_id:
        return _decide_agent_approval(db, approval, current_user, True,
                                      req.edited_payload if req else None, req.reason if req else None)

    # Enforce action execution on approval
    payload = approval.payload or {}
    result_log = {}

    if approval.action_type == ApprovalActionType.PUBLISH_JOB:
        job_id = payload.get("job_id")
        job = db.query(Job).filter(Job.id == job_id).first()
        if job:
            job.status = JobStatus.PUBLISHED
            result_log = {"action": "job_published", "job_id": job.id, "title": job.title}
            
    elif approval.action_type == ApprovalActionType.SEND_EMAIL:
        res = EmailService.send_email(
            to_email=payload.get("recipient_email"),
            subject=payload.get("subject"),
            body=payload.get("body")
        )
        email_record = EmailLog(
            recipient_email=payload.get("recipient_email"),
            subject=payload.get("subject"),
            body=payload.get("body"),
            status=res["status"]
        )
        db.add(email_record)
        result_log = res

    elif approval.action_type == ApprovalActionType.SCHEDULE_INTERVIEW:
        cal_res = CalendarService.create_meeting(
            title=payload.get("meeting_title", "Technical Interview"),
            start_time=payload.get("slot"),
            end_time=payload.get("slot"),
            attendee_email="candidate@example.com"
        )
        result_log = cal_res

    approval.status = ApprovalStatus.APPROVED
    approval.reviewer_id = current_user.id
    approval.result_log = result_log

    audit = AuditLog(
        user_id=current_user.id,
        action="APPROVE_REQUEST",
        entity_type="APPROVAL_REQUEST",
        entity_id=approval.id,
        details={"action_type": approval.action_type.value, "result": result_log}
    )
    db.add(audit)
    db.commit()
    db.refresh(approval)
    return approval

@router.post("/{approval_id}/reject", response_model=ApprovalResponse)
def reject_request(
    approval_id: str,
    req: ApprovalReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole(DECIDERS))
):
    approval = db.query(ApprovalRequest).filter(ApprovalRequest.id == approval_id).first()
    if not approval:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if approval.status != ApprovalStatus.PENDING:
        raise HTTPException(status_code=400, detail="This has already been decided")

    if approval.agent_run_id:
        return _decide_agent_approval(db, approval, current_user, False, None, req.reason)

    approval.status = ApprovalStatus.REJECTED
    approval.reviewer_id = current_user.id
    approval.rejection_reason = req.reason or "Rejected by HR Manager"

    audit = AuditLog(
        user_id=current_user.id,
        action="REJECT_REQUEST",
        entity_type="APPROVAL_REQUEST",
        entity_id=approval.id,
        details={"reason": approval.rejection_reason}
    )
    db.add(audit)
    db.commit()
    db.refresh(approval)
    return approval
