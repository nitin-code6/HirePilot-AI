"""
Job writer: the recruiter types only a role ("Backend Developer"); this agent drafts the whole
job from the company profile: description, skills, level, salary, location, a short social post
and the interview rounds with interviewers from the Team list. It saves a *draft*; nothing is
public until the recruiter approves publishing.
"""
from typing import Any, Dict, List, Optional

from app.agents.engine import AgentSpec, Finish, Tool, ToolCall, ToolContext, register
from app.agents.events import emit
from app.agents.team.role_library import LEVEL_YEARS, clean_title, detect_level, match_role
from app.models.enums import JobStatus, JobType
from app.models.models import Job, JobRound, User
from app.services.company import company_profile, get_company, list_team, salary_for_level

LEVEL_PREFIX = {"intern": "Intern", "junior": "Junior", "senior": "Senior", "lead": "Lead"}


# ---- tools -----------------------------------------------------------------------------

def get_company_profile(ctx: ToolContext) -> Dict[str, Any]:
    return {"ok": True, **company_profile(get_company(ctx.db))}


def get_salary_band(ctx: ToolContext, level: str) -> Dict[str, Any]:
    level = (level or "mid").lower()
    return {"ok": True, "level": level, "salary_range": salary_for_level(get_company(ctx.db), level)}


def list_team_tool(ctx: ToolContext) -> Dict[str, Any]:
    return {"ok": True, "team": [{"name": u.full_name, "email": u.email, "title": u.title or ""}
                                 for u in list_team(ctx.db)]}


def _pick_interviewer(team: List[User], round_name: str, used: set) -> Optional[User]:
    name = round_name.lower()
    wants_people = any(w in name for w in ("hr", "culture", "people", "fit"))
    for person in team:
        title = (person.title or "").lower()
        is_people = any(w in title for w in ("hr", "people", "talent", "recruit"))
        if person.id not in used and is_people == wants_people:
            return person
    return next((p for p in team if p.id not in used), team[0] if team else None)


def compose_description(company_name: str, about: str, summary: str, does: List[str], must: List[str],
                        nice: List[str], salary: Optional[str], benefits: List[str], location: str) -> str:
    def bullets(items):
        return "\n".join(f"- {i}" for i in items if i)

    parts = [summary.strip()]
    if about:
        parts.append(f"About {company_name}\n{about.strip()}")
    if does:
        parts.append(f"What you'll do\n{bullets(does)}")
    if must:
        parts.append(f"What you'll bring\n{bullets(must)}")
    if nice:
        parts.append(f"Nice to have (not required)\n{bullets(nice)}")
    offer = ([f"Salary: {salary}"] if salary else []) + list(benefits or [])
    if offer:
        parts.append(f"What we offer\n{bullets(offer)}")
    if location:
        parts.append(f"Where you'll work\n{location}")
    parts.append(f"{company_name} is an equal-opportunity employer. If you meet most, not all, of these points, "
                 "please apply anyway.")
    return "\n\n".join(parts)


def save_job_draft(ctx: ToolContext, title: str, summary: str, responsibilities: List[str], must_have: List[str],
                   nice_to_have: Optional[List[str]] = None, level: str = "mid", department: str = "",
                   min_experience_years: int = 0, salary_range: str = "", location: str = "",
                   employment_type: str = "full_time", ad_short: str = "",
                   rounds: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    db = ctx.db
    company = get_company(db)
    nice_to_have = nice_to_have or []
    location = location or company.location_policy or "Remote"
    salary_range = salary_range or salary_for_level(company, level) or ""
    try:
        job_type = JobType(employment_type)
    except ValueError:
        job_type = JobType.INTERNSHIP if level == "intern" else JobType.FULL_TIME

    job = db.query(Job).filter(Job.id == ctx.job_id).first() if ctx.job_id else None
    if job is None:
        job = Job(company_id=company.id, status=JobStatus.DRAFT, description="")
        db.add(job)
    elif job.status != JobStatus.DRAFT:
        return {"ok": False, "error": "This job is already live, so I won't overwrite it."}

    job.title = title.strip()[:255]
    job.level = level
    job.department = department or None
    job.location = location[:100]
    job.type = job_type
    job.salary_range = salary_range[:100] or None
    job.requirements = must_have[:8]
    job.preferred_skills = nice_to_have[:6]
    job.responsibilities = responsibilities[:8]
    job.min_experience_years = int(min_experience_years or 0)
    job.description = compose_description(company.name, company.about or "", summary, responsibilities, must_have,
                                          nice_to_have, salary_range, company.benefits or [], location)
    job.ad_text = job.description
    job.ad_short = (ad_short or f"We're hiring a {job.title} at {company.name}! {summary}")[:500]
    if ctx.context.get("interview_target"):
        job.interview_target = int(ctx.context["interview_target"])
    db.flush()

    # Interview rounds, each with someone from the Team list
    team = list_team(db)
    by_email = {u.email.lower(): u for u in team}
    wanted = rounds or company.default_rounds or [{"name": "Technical"}, {"name": "HR"}]
    for old in list(job.rounds):
        db.delete(old)
    db.flush()
    used: set = set()
    saved_rounds = []
    for i, r in enumerate(wanted[:4], start=1):
        name = str(r.get("name") or f"Round {i}")[:100]
        person = by_email.get(str(r.get("interviewer_email") or "").lower()) or _pick_interviewer(team, name, used)
        if person:
            used.add(person.id)
        db.add(JobRound(job_id=job.id, order=i, name=name, interviewer_id=person.id if person else None,
                        duration_minutes=int(r.get("duration_minutes") or 45)))
        saved_rounds.append({"name": name, "interviewer": person.full_name if person else None})

    ctx.run.job_id = job.id
    db.flush()
    return {"ok": True, "job_id": job.id, "title": job.title, "salary_range": job.salary_range,
            "must_have": job.requirements, "rounds": saved_rounds}


TOOLS = [
    Tool("get_company_profile", "Read the company profile: about, culture, benefits, salary bands, "
         "location policy, tech stack and default interview rounds.",
         {"type": "object", "properties": {}}, get_company_profile,
         label=lambda a, o: f"Read the {o.get('name', 'company')} profile."),
    Tool("get_salary_band", "Get the company's salary range for a level (intern, junior, mid, senior or lead).",
         {"type": "object", "properties": {"level": {"type": "string", "enum": list(LEVEL_YEARS)}},
          "required": ["level"]}, get_salary_band,
         label=lambda a, o: f"Checked the salary band for a {o['level']} role: {o['salary_range']}."),
    Tool("list_team", "List the people who can interview candidates (name, email, job title).",
         {"type": "object", "properties": {}}, list_team_tool,
         label=lambda a, o: f"Looked at the Team list ({len(o['team'])} interviewers)."),
    Tool("save_job_draft", "Save the drafted job. Call this once, at the end. It stays a private draft "
         "until the recruiter publishes it.",
         {"type": "object", "properties": {
             "title": {"type": "string", "description": "Clear, common job title"},
             "level": {"type": "string", "enum": list(LEVEL_YEARS)},
             "department": {"type": "string"},
             "summary": {"type": "string", "description": "Two warm sentences about the role"},
             "responsibilities": {"type": "array", "items": {"type": "string"}, "description": "3-6 items"},
             "must_have": {"type": "array", "items": {"type": "string"}, "description": "At most 5 skills"},
             "nice_to_have": {"type": "array", "items": {"type": "string"}, "description": "At most 4 skills"},
             "min_experience_years": {"type": "integer"},
             "salary_range": {"type": "string", "description": "From the salary band"},
             "location": {"type": "string"},
             "employment_type": {"type": "string", "enum": [t.value for t in JobType]},
             "ad_short": {"type": "string", "description": "Friendly social post under 280 characters"},
             "rounds": {"type": "array", "items": {"type": "object", "properties": {
                 "name": {"type": "string"}, "interviewer_email": {"type": "string"},
                 "duration_minutes": {"type": "integer"}}}},
         }, "required": ["title", "summary", "responsibilities", "must_have"]},
         save_job_draft,
         label=lambda a, o: (f"Saved the draft for {o['title']} ({o['salary_range']}), with "
                             f"{len(o['rounds'])} interview rounds." if o.get("ok") else
                             f"Couldn't save the draft: {o.get('error')}")),
]


# ---- built-in rules (used when there is no AI key) --------------------------------------

def policy(view) -> Any:
    role = str(view.context.get("role") or "").strip()
    if not view.done("get_company_profile"):
        return ToolCall("get_company_profile", thought=f"First I'll read our company profile so the "
                                                        f"{clean_title(role)} job sounds like us.")
    level = detect_level(role)
    if not view.done("get_salary_band"):
        return ToolCall("get_salary_band", {"level": level},
                        thought=f"The title suggests a {level}-level role, so I'll use that salary band.")
    if not view.done("list_team"):
        return ToolCall("list_team", thought="Next I'll pick interviewers for each round from the Team list.")
    saved = view.last("save_job_draft")
    if saved is None:
        profile = view.last("get_company_profile")["output"]
        band = view.last("get_salary_band")["output"]["salary_range"]
        team = view.last("list_team")["output"]["team"]
        spec = match_role(role)
        title = clean_title(role)
        if level in LEVEL_PREFIX and not title.lower().startswith(LEVEL_PREFIX[level].lower()) \
                and LEVEL_PREFIX[level].lower() not in title.lower():
            title = f"{LEVEL_PREFIX[level]} {title}"
        stack = {s.lower() for s in profile.get("tech_stack") or []}
        nice = [s for s in spec["nice_to_have"]]
        nice.sort(key=lambda s: s.lower() not in stack)  # prefer skills we actually use
        where = (profile.get("location_policy") or "Remote").split(" (")[0]
        where = where[:1].lower() + where[1:]
        rounds = []
        for r in profile.get("default_rounds") or []:
            rounds.append({"name": r["name"], "duration_minutes": r.get("duration_minutes", 45)})
        summary = (f"We're looking for a {title} to join our small, friendly "
                   f"{spec['department'].lower()} team at {profile['name']}. "
                   f"You'll help us build simple, useful products for small businesses.")
        return ToolCall("save_job_draft", {
            "title": title, "level": level, "department": spec["department"], "summary": summary,
            "responsibilities": spec["does"], "must_have": spec["must_have"][:5], "nice_to_have": nice[:4],
            "min_experience_years": LEVEL_YEARS[level], "salary_range": band,
            "location": profile.get("location_policy") or "", "ad_short":
                f"We're hiring a {title} at {profile['name']}! {profile.get('tagline') or ''}. "
                f"{band}, {where}. Apply now 👇".strip(),
            "employment_type": "internship" if level == "intern" else "full_time",
            "rounds": rounds,
        }, thought=f"I have what I need. Writing the {title} job now"
                   + (f", with {len(team)} interviewers to choose from." if team else "."))
    if saved["status"] != "ok":
        return Finish("I couldn't save the job draft. " + str(saved["output"].get("error", "")))
    out = saved["output"]
    return Finish(f"I drafted the {out['title']} job. Please read it through, change anything you like, "
                  f"and publish it when it looks right.")


SYSTEM_PROMPT = """You are the Job writer on a small company's hiring team.
The recruiter gives you only a role name. Draft a complete, inclusive, plain-English job post:
1. Call get_company_profile to learn about the company.
2. Decide the level from the role name (default mid) and call get_salary_band.
3. Call list_team to choose interviewers for the company's default rounds (technical people for
   technical rounds, the HR/people partner for HR rounds).
4. Call save_job_draft exactly once. Keep must-haves to the essentials (at most 5), avoid jargon and
   gendered words, never ask for more years than the level needs, and always include the salary band.
Then reply with one friendly sentence telling the recruiter the draft is ready to review."""

SPEC = register(AgentSpec(name="job_writer", label="Job writer", system_prompt=SYSTEM_PROMPT,
                          tools=TOOLS, policy=policy, max_steps=8))


def draft_job(db, role: str, interview_target: int = 5, engine=None):
    """Run the job writer for a role. Returns the finished AgentRun (its job_id is the draft)."""
    from app.agents.engine import engine as default_engine
    run = (engine or default_engine).start(
        db, "job_writer", f"Write a job for: {clean_title(role)}", trigger="manual",
        context={"role": role, "interview_target": interview_target},
    )
    if run.job_id and run.status.value == "completed":
        emit("job_drafted", {"job_id": run.job_id, "run_id": run.id}, db)
    return run
