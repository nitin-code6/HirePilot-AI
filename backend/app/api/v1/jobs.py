from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database.session import get_db
from app.models.models import Job, JobRound, User, Application, AuditLog
from app.models.enums import JobStatus, UserRole
from app.schemas.recruitment import JobCreate, JobUpdate, JobResponse, JobDraftRequest, JobRoundIn
from app.core.deps import get_current_user, RequireRole

router = APIRouter(prefix="/jobs", tags=["Jobs"])

@router.get("", response_model=List[JobResponse])
def list_jobs(
    status: Optional[JobStatus] = None,
    department: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Job)
    if status:
        query = query.filter(Job.status == status)
    if department:
        query = query.filter(Job.department.ilike(f"%{department}%"))
    if search:
        query = query.filter(Job.title.ilike(f"%{search}%") | Job.description.ilike(f"%{search}%"))
        
    jobs = query.order_by(Job.created_at.desc()).offset(skip).limit(limit).all()
    
    # Enrich with application counts
    result = []
    for j in jobs:
        count = db.query(Application).filter(Application.job_id == j.id).count()
        resp = JobResponse.model_validate(j)
        resp.applications_count = count
        result.append(resp)
    return result

@router.post("", response_model=JobResponse, status_code=status.HTTP_201_CREATED)
def create_job(
    req: JobCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    title = req.title.strip()
    duplicate = db.query(Job).filter(
        func.lower(Job.title) == title.lower(),
        func.lower(func.coalesce(Job.department, "")) == (req.department or "").strip().lower(),
        Job.status.in_([JobStatus.DRAFT, JobStatus.PUBLISHED]),
    ).first()
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An open requisition '{duplicate.title}' already exists in {duplicate.department or 'this department'}.",
        )

    job = Job(
        company_id=current_user.company_id,
        title=title,
        department=req.department,
        location=req.location,
        type=req.type,
        status=JobStatus.DRAFT,
        description=req.description,
        requirements=req.requirements,
        preferred_skills=req.preferred_skills,
        min_experience_years=req.min_experience_years,
        salary_range=req.salary_range
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    
    audit = AuditLog(
        user_id=current_user.id,
        action="CREATE_JOB",
        entity_type="JOB",
        entity_id=job.id,
        details={"title": job.title}
    )
    db.add(audit)
    db.commit()
    
    resp = JobResponse.model_validate(job)
    resp.applications_count = 0
    return resp

@router.get("/{job_id}", response_model=JobResponse)
def get_job(job_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    count = db.query(Application).filter(Application.job_id == job.id).count()
    resp = JobResponse.model_validate(job)
    resp.applications_count = count
    return resp

@router.patch("/{job_id}", response_model=JobResponse)
def update_job(
    job_id: str,
    req: JobUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    update_data = req.model_dump(exclude_unset=True)
    for key, val in update_data.items():
        setattr(job, key, val)
        
    db.commit()
    db.refresh(job)
    
    audit = AuditLog(
        user_id=current_user.id,
        action="UPDATE_JOB",
        entity_type="JOB",
        entity_id=job.id,
        details={"updated_fields": list(update_data.keys())}
    )
    db.add(audit)
    db.commit()
    
    count = db.query(Application).filter(Application.job_id == job.id).count()
    resp = JobResponse.model_validate(job)
    resp.applications_count = count
    return resp

@router.delete("/{job_id}")
def delete_job(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    db.delete(job)
    db.commit()
    return {"message": "Job deleted successfully"}


@router.post("/draft", status_code=status.HTTP_201_CREATED)
def draft_job_from_role(
    req: JobDraftRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    """The recruiter types only the role; the Job writer agent drafts the rest."""
    from app.agents.team.job_writer import draft_job

    role = (req.role or "").strip()
    if len(role) < 2:
        raise HTTPException(status_code=422, detail="Please type the role you're hiring for, e.g. Backend Developer.")
    if not 1 <= req.interview_target <= 50:
        raise HTTPException(status_code=422, detail="Choose between 1 and 50 people to interview.")
    run = draft_job(db, role, req.interview_target)
    if not run.job_id:
        raise HTTPException(status_code=500, detail="The job writer couldn't finish the draft. Please try again.")
    db.add(AuditLog(user_id=current_user.id, action="DRAFT_JOB_WITH_AI", entity_type="JOB", entity_id=run.job_id,
                    details={"role": role, "agent_run_id": run.id}))
    db.commit()
    return {"job_id": run.job_id, "run_id": run.id, "summary": run.summary, "mode": run.mode}


@router.put("/{job_id}/rounds", response_model=JobResponse)
def set_rounds(
    job_id: str,
    rounds: List[JobRoundIn],
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if not 1 <= len(rounds) <= 6:
        raise HTTPException(status_code=422, detail="A job needs between 1 and 6 interview rounds.")
    for old in list(job.rounds):
        db.delete(old)
    db.flush()
    for i, r in enumerate(rounds, start=1):
        if not r.name.strip():
            raise HTTPException(status_code=422, detail=f"Round {i} needs a name.")
        db.add(JobRound(job_id=job.id, order=i, name=r.name.strip()[:100], interviewer_id=r.interviewer_id or None,
                        duration_minutes=max(15, min(int(r.duration_minutes or 45), 240))))
    db.commit()
    db.refresh(job)
    resp = JobResponse.model_validate(job)
    resp.applications_count = db.query(Application).filter(Application.job_id == job.id).count()
    return resp


@router.post("/{job_id}/publish-request")
def publish_request(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    """Ask the Advertiser to get this job ready to publish (it files the approval)."""
    from app.agents.team.advertiser import pending_publish, request_publish

    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status == JobStatus.PUBLISHED:
        raise HTTPException(status_code=400, detail="This job is already live.")
    run_id = request_publish(db, job_id)
    approval = pending_publish(db, job_id)
    return {"run_id": run_id, "approval_id": approval.id if approval else None}


@router.get("/{job_id}/advertising")
def advertising(job_id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Where the job is advertised, share links, and any publish request waiting for a decision."""
    from app.agents.team.advertiser import job_stats, next_check_at, pending_publish
    from app.services.company import get_company
    from app.services.job_boards import CHANNELS, DEFAULT_CHANNELS, job_url, share_links

    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    approval = pending_publish(db, job_id)
    live = job.status == JobStatus.PUBLISHED
    stats = job_stats(db, job)
    return {
        "channels": [{"key": c.key, "label": c.label, "kind": c.kind, "description": c.description,
                      "default": c.key in DEFAULT_CHANNELS} for c in CHANNELS.values()],
        "postings": [{"channel": p.channel, "label": CHANNELS[p.channel].label if p.channel in CHANNELS else p.channel,
                      "status": p.status, "url": p.external_url, "error": p.error, "posted_at": p.posted_at}
                     for p in job.postings],
        "public_url": job_url(job) if live else None,
        "next_check_on": next_check_at(job).date().isoformat() if next_check_at(job) else None,
        "good_matches": stats["good_matches"], "applicants": stats["applicants"],
        "good_matches_wanted": stats["good_matches_wanted"],
        "share": share_links(job, get_company(db).name) if live else None,
        "pending_approval": {"id": approval.id, "title": approval.title, "description": approval.description,
                             "args": (approval.payload or {}).get("tool_args", {}), "run_id": approval.agent_run_id}
        if approval else None,
    }


@router.post("/{job_id}/check-now")
def check_now(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(RequireRole([UserRole.ADMIN, UserRole.HR_MANAGER, UserRole.RECRUITER]))
):
    """Ask the Advertiser to check this live job today instead of waiting for its check day."""
    from app.agents.team.advertiser import request_check
    from app.models.models import AgentRun

    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != JobStatus.PUBLISHED:
        raise HTTPException(status_code=400, detail="Only live jobs can be checked.")
    run_id = request_check(db, job_id, trigger="manual")
    if not run_id:
        raise HTTPException(status_code=409, detail="A check is already waiting for your decision on the Approvals page.")
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    return {"run_id": run_id, "status": run.status.value, "summary": run.summary}
