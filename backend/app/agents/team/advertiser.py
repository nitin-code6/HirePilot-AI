"""
Advertiser: gets jobs in front of people and keeps an eye on how they are doing.

Task "publish" (woken when the Job writer finishes a draft): checks the job and asks the
recruiter to publish it (human checkpoint 1). Once approved, the job goes live on the careers
page, Google Jobs, the job feed and the job boards.
"""
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from app.agents.engine import AgentSpec, Approval, Finish, Tool, ToolCall, ToolContext, engine, register, remember
from app.agents.events import on
from app.models.enums import ApprovalActionType, ApprovalStatus, JobStatus
from app.models.models import Application, ApprovalRequest, Job
from app.services.company import get_company, slugify
from app.services.job_boards import CHANNELS, DEFAULT_CHANNELS, job_url, post_to_boards

GOOD_MATCH = 60.0


def _job(ctx: ToolContext) -> Job:
    job = ctx.db.query(Job).filter(Job.id == ctx.job_id).first()
    if job is None:
        raise ValueError("The job no longer exists.")
    return job


IN_SENTENCE = {"careers": "your careers page", "feed": "job sites that read your feed"}


def _channel_names(keys: List[str]) -> str:
    names = [IN_SENTENCE.get(k, CHANNELS[k].label) for k in keys if k in CHANNELS]
    return ", ".join(names[:-1]) + (" and " if len(names) > 1 else "") + names[-1] if names else "nowhere"


def job_stats(db, job: Job) -> Dict[str, Any]:
    apps = db.query(Application).filter(Application.job_id == job.id).all()
    scored = [a.match_score for a in apps if a.match_score is not None]
    good = sum(1 for s in scored if s >= GOOD_MATCH)
    live_days = (datetime.utcnow() - job.published_at).days if job.published_at else 0
    by_source: Dict[str, int] = {}
    for a in apps:
        by_source[a.source or "manual"] = by_source.get(a.source or "manual", 0) + 1
    return {
        "title": job.title, "status": job.status.value, "days_live": live_days,
        "applicants": len(apps), "good_matches": good, "interview_target": job.interview_target or 5,
        "review_after_days": job.review_after_days, "apply_deadline": job.apply_deadline,
        "salary_listed": bool(job.salary_range), "must_have_count": len(job.requirements or []),
        "min_experience_years": job.min_experience_years, "description_words": len((job.description or "").split()),
        "channels_live": [p.channel for p in job.postings if p.status == "live"], "applicants_by_source": by_source,
    }


# ---- tools -----------------------------------------------------------------------------

def get_job_stats(ctx: ToolContext) -> Dict[str, Any]:
    return {"ok": True, **job_stats(ctx.db, _job(ctx))}


def unique_slug(db, job: Job) -> str:
    base = slugify(job.title)
    slug, n = base, 2
    while db.query(Job).filter(Job.slug == slug, Job.id != job.id).first():
        slug, n = f"{base}-{n}", n + 1
    return slug


def publish_job(ctx: ToolContext, channels: Optional[List[str]] = None, review_after_days: int = 7,
                apply_deadline: Optional[str] = None) -> Dict[str, Any]:
    db = ctx.db
    job = _job(ctx)
    if job.status == JobStatus.PUBLISHED:
        return {"ok": False, "error": "This job is already live."}
    channels = [c for c in (channels or DEFAULT_CHANNELS) if c in CHANNELS]
    if "careers" not in channels:
        channels.insert(0, "careers")
    deadline = None
    if apply_deadline:
        try:
            deadline = datetime.fromisoformat(str(apply_deadline)[:19])
        except ValueError:
            return {"ok": False, "error": f"I couldn't read the deadline {apply_deadline!r}."}
        if deadline.date() <= datetime.utcnow().date():
            return {"ok": False, "error": "The deadline must be in the future."}
    job.slug = job.slug or unique_slug(db, job)
    job.status = JobStatus.PUBLISHED
    job.published_at = datetime.utcnow()
    job.review_after_days = max(1, min(int(review_after_days or 7), 90))
    job.apply_deadline = deadline
    postings = post_to_boards(db, job, channels)
    db.flush()
    check_day = job.published_at + timedelta(days=job.review_after_days)
    remember(db, job.id, "advertiser", f"Published on {_channel_names(channels)}.", kind="action",
             data={"channels": channels, "check_day": check_day.date().isoformat()})
    return {"ok": True, "url": job_url(job), "channels": channels,
            "boards": {p.channel: p.status for p in postings},
            "check_day": check_day.date().isoformat(),
            "apply_deadline": deadline.date().isoformat() if deadline else None}


def _publish_approval(ctx: ToolContext, args: Dict[str, Any]) -> Approval:
    job = _job(ctx)
    channels = [c for c in (args.get("channels") or DEFAULT_CHANNELS) if c in CHANNELS]
    days = int(args.get("review_after_days") or 7)
    deadline = args.get("apply_deadline")
    return Approval(
        title=f"Publish the {job.title} job",
        description=(f"It will go live on {_channel_names(channels)}. "
                     f"I'll check how it's doing after {days} day{'s' if days != 1 else ''}"
                     + (f", and close it on {str(deadline)[:10]}." if deadline else ".")),
        action_type=ApprovalActionType.PUBLISH_JOB,
        payload={"job_id": job.id, "title": job.title, "salary": job.salary_range, "location": job.location,
                 "ad_short": job.ad_short, "channels": [CHANNELS[c].label for c in channels]},
    )


TOOLS = [
    Tool("get_job_stats", "Look at the job: status, days live, applicants, good matches (score >= 60), "
         "interview target, channels, and simple quality signals of the job post.",
         {"type": "object", "properties": {}}, get_job_stats,
         label=lambda a, o: (f"Checked {o['title']}: {o['applicants']} applicants, {o['good_matches']} good matches "
                             f"(goal: {o['interview_target']} interviews)." if o['status'] == 'published'
                             else f"Checked the {o['title']} draft: salary {'listed' if o['salary_listed'] else 'missing'}, "
                                  f"{o['must_have_count']} must-have skills, {o['description_words']} words.")),
    Tool("publish_job", "Publish the job on the chosen channels. Needs the recruiter's approval.",
         {"type": "object", "properties": {
             "channels": {"type": "array", "items": {"type": "string", "enum": list(CHANNELS)}},
             "review_after_days": {"type": "integer", "description": "Days until the first check (suggest 7)"},
             "apply_deadline": {"type": "string", "description": "Optional last day to apply, YYYY-MM-DD"}}},
         publish_job, gated=True, approval=_publish_approval,
         label=lambda a, o: (f"Published. It's live at {o['url']} and on {len(o['channels'])} channels."
                             if o.get("ok") else f"Couldn't publish: {o.get('error')}")),
]


# ---- built-in rules ---------------------------------------------------------------------

def _publish_policy(view) -> Any:
    stats = view.last("get_job_stats")
    if stats is None:
        return ToolCall("get_job_stats", thought="A new draft is ready. Let me check it before suggesting we publish.")
    s = stats["output"]
    if s.get("status") == "published" and not view.done("publish_job"):
        return Finish(f"{s['title']} is already live, so there's nothing to do.")
    pub = view.last("publish_job")
    if pub is None:
        notes = []
        if not s["salary_listed"]:
            notes.append("there's no salary yet, which usually means fewer applicants")
        if s["must_have_count"] > 6:
            notes.append(f"{s['must_have_count']} must-have skills may put people off")
        thought = ("It looks complete. " if not notes else "One thing to know: " + "; ".join(notes) + ". ") + \
                  "I'll ask you before posting it anywhere."
        return ToolCall("publish_job", {"channels": DEFAULT_CHANNELS, "review_after_days": s.get("review_after_days") or 7},
                        thought=thought)
    if pub["status"] == "declined":
        return Finish(f"Okay, {s['title']} stays a private draft. Publish it from the job page whenever you're ready.")
    if pub["status"] != "ok":
        return Finish(f"I couldn't publish {s['title']}: {pub['output'].get('error')}")
    o = pub["output"]
    return Finish(f"{s['title']} is live on {len(o['channels'])} channels. "
                  f"I'll check how it's doing on {o['check_day']}.")


def policy(view) -> Any:
    return _publish_policy(view)


SYSTEM_PROMPT = """You are the Advertiser on a small company's hiring team. You get jobs seen by the
right people and keep an eye on how they are doing.
Task "publish": call get_job_stats, then call publish_job with all channels unless there is a reason
not to, and review_after_days from the job (default 7). Publishing needs the recruiter's approval;
the system asks them. Mention anything in the post that may reduce applicants (no salary, too many
must-haves, too many years asked). Finish with one short, friendly sentence."""

SPEC = register(AgentSpec(name="advertiser", label="Advertiser", system_prompt=SYSTEM_PROMPT,
                          tools=TOOLS, policy=policy, max_steps=8))


def pending_publish(db, job_id: str) -> Optional[ApprovalRequest]:
    return (db.query(ApprovalRequest)
            .filter(ApprovalRequest.job_id == job_id, ApprovalRequest.tool_name == "publish_job",
                    ApprovalRequest.status == ApprovalStatus.PENDING).first())


def request_publish(db, job_id: str, trigger: str = "manual"):
    """Start a publish run unless one is already waiting for the recruiter."""
    existing = pending_publish(db, job_id)
    if existing:
        return existing.agent_run_id
    job = db.query(Job).filter(Job.id == job_id).first()
    if job is None or job.status == JobStatus.PUBLISHED:
        return None
    run = engine.start(db, "advertiser", f"Get {job.title} ready to publish", trigger=trigger,
                       context={"task": "publish"}, job_id=job.id)
    return run.id


@on("job_drafted")
def _on_job_drafted(db, payload: Dict[str, Any]) -> None:
    request_publish(db, payload["job_id"], trigger="job_created")


def ensure_public_slugs(db) -> int:
    """Live jobs created before careers pages existed get a web address, so they show up there too."""
    jobs = db.query(Job).filter(Job.status == JobStatus.PUBLISHED, Job.slug.is_(None)).all()
    for job in jobs:
        job.slug = unique_slug(db, job)
        job.published_at = job.published_at or job.created_at
        db.flush()
    db.commit()
    return len(jobs)
