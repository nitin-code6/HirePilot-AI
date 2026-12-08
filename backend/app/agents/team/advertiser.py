"""
Advertiser: gets jobs in front of people and keeps an eye on how they are doing.

Tasks:
  publish   woken when the Job writer finishes a draft. Asks to publish (human checkpoint 1); once
            approved the job goes live on the careers page, Google Jobs, the job feed and the boards.
  check     woken on the check day the recruiter chose. If good matches are fewer than 3x the
            interview target, diagnoses the ad and proposes a rewrite plus more channels (checkpoint 2).
  close     woken after screening. With 5x the target in good matches, suggests closing early (checkpoint 3).
  deadline  woken when the recruiter's deadline passes. Closes the job (no approval: they chose the date).
Each check reads the job's memory, so the agent learns what a rewrite changed.
"""
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from app.agents.engine import AgentSpec, Approval, Finish, Tool, ToolCall, ToolContext, engine, register, remember
import re

from app.agents.events import on
from app.agents.engine import recall
from app.agents.team.role_library import LEVEL_YEARS
from app.models.enums import AgentRunStatus, ApprovalActionType, ApprovalStatus, JobStatus
from app.models.models import AgentMemory, AgentRun, Application, ApprovalRequest, Job
from app.services.company import get_company, salary_for_level, slugify
from app.services.job_boards import BOARDS, CHANNELS, DEFAULT_CHANNELS, close_postings, job_url, post_to_boards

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
    target = job.interview_target or 5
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
        "good_matches_wanted": 3 * target, "plenty_of_matches": 5 * target,
        "next_check_on": next_check_at(job).date().isoformat() if next_check_at(job) else None,
    }


def next_check_at(job: Job) -> Optional[datetime]:
    if job.status != JobStatus.PUBLISHED or not job.published_at:
        return None
    return (job.last_health_check_at or job.published_at) + timedelta(days=job.review_after_days or 7)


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


def diagnose_ad(db, job: Job) -> Dict[str, Any]:
    """Rule-based review of a job ad: what usually keeps good people from applying, and a fix for each."""
    issues: List[str] = []
    suggested: Dict[str, Any] = {}
    must = list(job.requirements or [])
    nice = list(job.preferred_skills or [])
    if not job.salary_range:
        band = salary_for_level(get_company(db), job.level or "mid")
        if band:
            issues.append(f"There's no salary. Posts with a salary get noticeably more applicants (add {band}).")
            suggested["salary_range"] = band
    if len(must) > 5:
        issues.append(f"{len(must)} must-have skills is a lot. Many good people skip jobs where they miss one. "
                      f"Keep the top 5, move the rest to nice-to-have.")
        suggested["must_have"], suggested["nice_to_have"] = must[:5], (must[5:] + nice)[:6]
    norm = LEVEL_YEARS.get(job.level or "mid", 3)
    if (job.min_experience_years or 0) > norm + 1:
        issues.append(f"Asking for {job.min_experience_years} years is high for a {job.level or 'mid'}-level role. "
                      f"{norm} years is usual.")
        suggested["min_experience_years"] = norm
    title = job.title or ""
    if re.search(r"ninja|rockstar|guru|wizard|\(|/", title, re.I) or len(title) > 50:
        clean = re.sub(r"\s*\(.*?\)", "", title)
        clean = re.sub(r"\b(ninja|rockstar|guru|wizard)\b", "Engineer", clean, flags=re.I).split("/")[0].strip()
        if clean and clean != title:
            issues.append(f"The title \"{title}\" is harder to search for. \"{clean}\" is what people type.")
            suggested["title"] = clean
    words = len((job.description or "").split())
    if words > 700:
        issues.append(f"The post is long ({words} words). Shorter posts get read to the end.")
    live = {p.channel for p in job.postings if p.status == "live"}
    missing = [b for b in BOARDS if b not in live]
    if missing:
        issues.append(f"It isn't on {', '.join(CHANNELS[m].label for m in missing)} yet.")
        suggested["add_channels"] = missing
    if not issues:
        issues.append("The post itself looks fine, so the pool may just be small. Sharing it on LinkedIn "
                      "and asking the team for referrals usually helps.")
    return {"issues": issues, "suggested": suggested}


def diagnose_job_ad(ctx: ToolContext) -> Dict[str, Any]:
    return {"ok": True, **diagnose_ad(ctx.db, _job(ctx))}


def revise_job_ad(ctx: ToolContext, title: Optional[str] = None, must_have: Optional[List[str]] = None,
                  nice_to_have: Optional[List[str]] = None, min_experience_years: Optional[int] = None,
                  salary_range: Optional[str] = None, add_channels: Optional[List[str]] = None,
                  next_check_days: int = 7) -> Dict[str, Any]:
    from app.agents.team.job_writer import compose_description

    db = ctx.db
    job = _job(ctx)
    if job.status != JobStatus.PUBLISHED:
        return {"ok": False, "error": "The job isn't live any more."}
    before = job_stats(db, job)
    changes: List[str] = []
    if title and title.strip() and title.strip() != job.title:
        changes.append(f"title: {job.title} -> {title.strip()}")
        job.title = title.strip()[:255]
    if must_have is not None and list(must_have) != list(job.requirements or []):
        changes.append(f"must-haves: {len(job.requirements or [])} -> {len(must_have)}")
        job.requirements = list(must_have)[:8]
    if nice_to_have is not None:
        job.preferred_skills = list(nice_to_have)[:6]
    if min_experience_years is not None and int(min_experience_years) != (job.min_experience_years or 0):
        changes.append(f"experience: {job.min_experience_years} -> {int(min_experience_years)} years")
        job.min_experience_years = int(min_experience_years)
    if salary_range and salary_range != job.salary_range:
        changes.append(f"salary added: {salary_range}")
        job.salary_range = salary_range[:100]
    if changes:
        company = get_company(db)
        summary = (job.description or "").split("\n\n")[0]
        job.description = compose_description(company.name, company.about or "", summary, job.responsibilities or [],
                                              job.requirements or [], job.preferred_skills or [], job.salary_range,
                                              company.benefits or [], job.location or "")
        job.ad_text = job.description
    added = [c for c in (add_channels or []) if c in BOARDS]
    if added:
        post_to_boards(db, job, added)
        changes.append(f"now also on {', '.join(CHANNELS[c].label for c in added)}")
    job.last_health_check_at = datetime.utcnow()
    job.review_after_days = max(1, min(int(next_check_days or 7), 90))
    db.flush()
    remember(db, job.id, "advertiser", "Rewrote the ad: " + ("; ".join(changes) or "no text changes") + ".",
             kind="action", data={"revision": True, "changes": changes, "applicants_before": before["applicants"],
                                  "good_before": before["good_matches"], "measured": False})
    return {"ok": True, "changes": changes, "next_check_on": next_check_at(job).date().isoformat()}


def _live_for(days: int) -> str:
    if days < 1:
        return "Live for less than a day"
    return f"After {days} day{'' if days == 1 else 's'} live"


def _revise_approval(ctx: ToolContext, args: Dict[str, Any]) -> Approval:
    job = _job(ctx)
    s = job_stats(ctx.db, job)
    lines = []
    if args.get("title"):
        lines.append(f"Rename it to \"{args['title']}\"")
    if args.get("salary_range"):
        lines.append(f"Show the salary: {args['salary_range']}")
    if args.get("must_have") is not None:
        lines.append(f"Keep {len(args['must_have'])} must-have skills: {', '.join(args['must_have'])}")
    if args.get("min_experience_years") is not None:
        lines.append(f"Ask for {args['min_experience_years']} years of experience instead of {job.min_experience_years}")
    if args.get("add_channels"):
        lines.append("Also post on " + ", ".join(CHANNELS[c].label for c in args["add_channels"] if c in CHANNELS))
    days = int(args.get("next_check_days") or 7)
    return Approval(
        title=f"Improve the {job.title} job post",
        description=(f"{_live_for(s['days_live'])}, it has {s['good_matches']} good "
                     f"match{'' if s['good_matches'] == 1 else 'es'}. To pick {s['interview_target']} people to "
                     f"interview, we hoped for about {s['good_matches_wanted']}. "
                     f"Here's what I'd change, then I'll check again in {days} days."),
        action_type=ApprovalActionType.REVISE_JOB_AD,
        payload={"job_id": job.id, "changes": lines or ["Share it on more channels"], "check_again_in_days": days},
    )


def close_job(ctx: ToolContext, reason: str = "") -> Dict[str, Any]:
    db = ctx.db
    job = _job(ctx)
    if job.status != JobStatus.PUBLISHED:
        return {"ok": False, "error": "The job isn't live."}
    job.status = JobStatus.CLOSED
    taken_down = close_postings(db, job)
    s = job_stats(db, job)
    remember(db, job.id, "advertiser", f"Closed early with {s['good_matches']} good matches from {s['applicants']} "
             f"applicants. {reason}".strip(), kind="outcome", data={"good": s["good_matches"], "applicants": s["applicants"]})
    return {"ok": True, "taken_down_from": taken_down, "applicants": s["applicants"], "good_matches": s["good_matches"]}


def _close_approval(ctx: ToolContext, args: Dict[str, Any]) -> Approval:
    job = _job(ctx)
    s = job_stats(ctx.db, job)
    return Approval(
        title=f"Close the {job.title} job? You have plenty of good people",
        description=(f"{s['good_matches']} good matches from {s['applicants']} applicants, and you want to interview "
                     f"{s['interview_target']}. Closing now takes it off your careers page and job boards, so "
                     f"nobody else spends time applying."),
        action_type=ApprovalActionType.CLOSE_JOB,
        payload={"job_id": job.id, "good_matches": s["good_matches"], "applicants": s["applicants"]},
    )


def close_job_on_deadline(ctx: ToolContext) -> Dict[str, Any]:
    db = ctx.db
    job = _job(ctx)
    if not job.apply_deadline or job.apply_deadline > datetime.utcnow():
        return {"ok": False, "error": "The deadline hasn't passed, so I won't close it."}
    if job.status != JobStatus.PUBLISHED:
        return {"ok": False, "error": "The job isn't live."}
    job.status = JobStatus.CLOSED
    close_postings(db, job)
    s = job_stats(db, job)
    remember(db, job.id, "advertiser", f"Closed on its deadline with {s['applicants']} applicants "
             f"({s['good_matches']} good matches).", kind="outcome")
    return {"ok": True, "applicants": s["applicants"], "good_matches": s["good_matches"]}


def remember_lesson(ctx: ToolContext, lesson: str) -> Dict[str, Any]:
    db = ctx.db
    for mem in db.query(AgentMemory).filter(AgentMemory.job_id == ctx.job_id, AgentMemory.kind == "action").all():
        if (mem.data or {}).get("revision") and not (mem.data or {}).get("measured"):
            mem.data = {**mem.data, "measured": True}
    remember(db, ctx.job_id, "advertiser", lesson[:500], kind="lesson")
    return {"ok": True}


def get_job_memory(ctx: ToolContext) -> Dict[str, Any]:
    return {"ok": True, "memory": [{"when": m.created_at.date().isoformat(), "kind": m.kind, "text": m.text,
                                    "data": m.data or {}} for m in recall(ctx.db, ctx.job_id)]}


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
    Tool("get_job_memory", "Read what the team remembers about this job: past actions, rewrites and their results.",
         {"type": "object", "properties": {}}, get_job_memory,
         label=lambda a, o: f"Read my notes on this job ({len(o['memory'])} entries)."),
    Tool("diagnose_job_ad", "Review the job post for things that keep good people from applying, with a fix for each.",
         {"type": "object", "properties": {}}, diagnose_job_ad,
         label=lambda a, o: f"Reviewed the post and found {len(o['issues'])} thing{'s' if len(o['issues']) != 1 else ''} to improve."),
    Tool("revise_job_ad", "Improve the live job post (title, must-haves, experience, salary) and/or add channels. "
         "Needs the recruiter's approval.",
         {"type": "object", "properties": {
             "title": {"type": "string"}, "must_have": {"type": "array", "items": {"type": "string"}},
             "nice_to_have": {"type": "array", "items": {"type": "string"}},
             "min_experience_years": {"type": "integer"}, "salary_range": {"type": "string"},
             "add_channels": {"type": "array", "items": {"type": "string", "enum": BOARDS}},
             "next_check_days": {"type": "integer"}}},
         revise_job_ad, gated=True, approval=_revise_approval,
         label=lambda a, o: ("Updated the post: " + ("; ".join(o["changes"]) or "shared more widely")
                             + f". Next check {o['next_check_on']}." if o.get("ok") else f"Couldn't update: {o.get('error')}")),
    Tool("close_job", "Close the job early because there are plenty of good matches. Needs the recruiter's approval.",
         {"type": "object", "properties": {"reason": {"type": "string"}}},
         close_job, gated=True, approval=_close_approval,
         label=lambda a, o: (f"Closed the job and took it down from {o['taken_down_from']} job boards."
                             if o.get("ok") else f"Couldn't close: {o.get('error')}")),
    Tool("close_job_on_deadline", "Close the job because the deadline the recruiter chose has passed.",
         {"type": "object", "properties": {}}, close_job_on_deadline,
         label=lambda a, o: (f"The deadline passed, so I closed it ({o['applicants']} applicants)."
                             if o.get("ok") else f"Didn't close: {o.get('error')}")),
    Tool("remember_lesson", "Write down a lesson for next time (e.g. what a rewrite changed).",
         {"type": "object", "properties": {"lesson": {"type": "string"}}, "required": ["lesson"]},
         remember_lesson, label=lambda a, o: f"Noted for next time: {a.get('lesson')}"),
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


def _unmeasured_revision(view) -> Optional[Dict[str, Any]]:
    mem = view.last("get_job_memory")
    for m in reversed((mem or {}).get("output", {}).get("memory", [])):
        if m["kind"] == "action" and m["data"].get("revision") and not m["data"].get("measured"):
            return m
    return None


def _check_policy(view) -> Any:
    if not view.done("get_job_memory"):
        return ToolCall("get_job_memory", thought="It's check day. First, what have we tried before?")
    stats = view.last("get_job_stats")
    if stats is None:
        return ToolCall("get_job_stats")
    s = stats["output"]
    if s["status"] != "published":
        return Finish(f"{s['title']} isn't live any more, so there's nothing to check.")
    revision = _unmeasured_revision(view)
    if revision and not view.done("remember_lesson"):
        d = revision["data"]
        lesson = (f"After the rewrite ({'; '.join(d.get('changes', [])) or 'more channels'}), applicants went from "
                  f"{d.get('applicants_before', 0)} to {s['applicants']} and good matches from "
                  f"{d.get('good_before', 0)} to {s['good_matches']}.")
        return ToolCall("remember_lesson", {"lesson": lesson}, thought="Let me note what the last rewrite changed.")
    if s["good_matches"] >= s["good_matches_wanted"]:
        return Finish(f"{s['title']} is doing well: {s['good_matches']} good matches from {s['applicants']} applicants, "
                      f"plenty to pick {s['interview_target']} to interview. No changes needed.")
    if not view.done("diagnose_job_ad"):
        return ToolCall("diagnose_job_ad", thought=f"Only {s['good_matches']} good matches so far; we hoped for "
                                                   f"{s['good_matches_wanted']}. Let me see why.")
    rev = view.last("revise_job_ad")
    if rev is None:
        d = view.last("diagnose_job_ad")["output"]
        args = {**d["suggested"], "next_check_days": s.get("review_after_days") or 7}
        return ToolCall("revise_job_ad", args, thought=" ".join(d["issues"]))
    if rev["status"] == "declined":
        return Finish(f"Okay, I'll leave {s['title']} as it is and check again in {s.get('review_after_days') or 7} days.")
    if rev["status"] != "ok":
        return Finish(f"I couldn't update the post: {rev['output'].get('error')}")
    return Finish(f"Updated {s['title']}. I'll check again on {rev['output']['next_check_on']} and tell you if it helped.")


def _close_policy(view) -> Any:
    stats = view.last("get_job_stats")
    if stats is None:
        return ToolCall("get_job_stats", thought="Lots of applications are coming in. Do we have enough good people?")
    s = stats["output"]
    if s["status"] != "published" or s["good_matches"] < s["plenty_of_matches"]:
        return Finish(f"{s['good_matches']} good matches so far, so I'll keep {s['title']} open.")
    closed = view.last("close_job")
    if closed is None:
        return ToolCall("close_job", {"reason": f"{s['good_matches']} good matches for {s['interview_target']} interviews."},
                        thought=f"{s['good_matches']} good matches is {s['good_matches'] // max(1, s['interview_target'])}x "
                                f"what we need. Closing early saves everyone time.")
    if closed["status"] == "declined":
        return Finish(f"Okay, {s['title']} stays open. I won't ask again.")
    return Finish(f"Closed {s['title']} with {s['good_matches']} good matches. Time to pick who to interview!")


def _deadline_policy(view) -> Any:
    done = view.last("close_job_on_deadline")
    if done is None:
        return ToolCall("close_job_on_deadline", thought="The last day to apply has passed.")
    if done["status"] != "ok":
        return Finish(f"Nothing to close: {done['output'].get('error')}")
    o = done["output"]
    return Finish(f"Closed on its deadline with {o['applicants']} applicants ({o['good_matches']} good matches).")


def policy(view) -> Any:
    task = view.context.get("task", "publish")
    return {"check": _check_policy, "close": _close_policy, "deadline": _deadline_policy}.get(task, _publish_policy)(view)


SYSTEM_PROMPT = """You are the Advertiser on a small company's hiring team. You get jobs seen by the
right people and keep an eye on how they are doing.
Task "publish": call get_job_stats, then call publish_job with all channels unless there is a reason
not to, and review_after_days from the job (default 7). Publishing needs the recruiter's approval;
the system asks them. Mention anything in the post that may reduce applicants (no salary, too many
must-haves, too many years asked).
Task "check": read get_job_memory (if a past rewrite has not been measured, compare and call
remember_lesson), then get_job_stats. If good matches are at least good_matches_wanted, finish. Otherwise
call diagnose_job_ad and propose revise_job_ad with the fixes that matter most and next_check_days from
the job. Learn from memory: do not repeat a change that did not help.
Task "close": get_job_stats; only if good_matches >= plenty_of_matches, call close_job.
Task "deadline": call close_job_on_deadline.
Always finish with one or two short, friendly sentences for a non-technical recruiter."""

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


def _busy(db, job_id: str, task: str) -> bool:
    """True if an advertiser run for this job and task is still working or waiting for a decision."""
    runs = (db.query(AgentRun).filter(AgentRun.job_id == job_id, AgentRun.agent == "advertiser",
                                      AgentRun.status.in_([AgentRunStatus.RUNNING, AgentRunStatus.WAITING_APPROVAL]))
            .all())
    return any((r.context or {}).get("task") == task for r in runs)


def request_check(db, job_id: str, trigger: str = "check_day_reached"):
    job = db.query(Job).filter(Job.id == job_id).first()
    if job is None or job.status != JobStatus.PUBLISHED or _busy(db, job_id, "check"):
        return None
    job.last_health_check_at = datetime.utcnow()  # the next check is counted from now
    db.commit()
    return engine.start(db, "advertiser", f"Check how {job.title} is doing", trigger=trigger,
                        context={"task": "check"}, job_id=job.id).id


def request_deadline_close(db, job_id: str):
    job = db.query(Job).filter(Job.id == job_id).first()
    if job is None or job.status != JobStatus.PUBLISHED or _busy(db, job_id, "deadline"):
        return None
    return engine.start(db, "advertiser", f"Close {job.title}: its deadline passed", trigger="deadline_passed",
                        context={"task": "deadline"}, job_id=job.id).id


def maybe_suggest_close(db, job_id: str):
    """Smart close: ask (once) when good matches reach 5x the interview target."""
    job = db.query(Job).filter(Job.id == job_id).first()
    if job is None or job.status != JobStatus.PUBLISHED:
        return None
    if job_stats(db, job)["good_matches"] < 5 * (job.interview_target or 5):
        return None
    asked = db.query(ApprovalRequest).filter(ApprovalRequest.job_id == job_id,
                                             ApprovalRequest.tool_name == "close_job").first()
    if asked or _busy(db, job_id, "close"):
        return None
    return engine.start(db, "advertiser", f"See if {job.title} has enough good people to close",
                        trigger="application_received", context={"task": "close"}, job_id=job.id).id


@on("application_screened")
def _on_screened(db, payload: Dict[str, Any]) -> None:
    maybe_suggest_close(db, payload["job_id"])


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
