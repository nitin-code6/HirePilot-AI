import json

import pytest

from app.agents.engine import AgentEngine
from app.agents.team.job_writer import draft_job
from app.agents.team.role_library import clean_title, detect_level, match_role
from app.models.enums import AgentRunStatus, JobStatus, JobType
from app.models.models import AgentRun, Job
from app.services.company import ensure_company_profile, ensure_demo_team


@pytest.fixture()
def company(db):
    ensure_company_profile(db)
    ensure_demo_team(db)


class NoLLM:
    available = False


class ScriptedLLM:
    available = True

    def __init__(self, replies):
        self.replies = list(replies)

    def chat_with_tools(self, messages, tools, **kw):
        return self.replies.pop(0) if self.replies else None


def _call(i, name, args):
    return {"role": "assistant", "content": None, "tool_calls": [
        {"id": f"c{i}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


@pytest.mark.parametrize("title,level", [
    ("Backend Developer", "mid"), ("Senior Data Scientist", "senior"), ("Sr. Frontend Engineer", "senior"),
    ("Junior QA Engineer", "junior"), ("Lead ML Engineer", "lead"), ("Product Design Intern", "intern"),
    ("Product Manager", "mid"),
])
def test_level_detection(title, level):
    assert detect_level(title) == level


def test_role_matching_and_title_cleanup():
    assert match_role("full stack developer")["must_have"][1] == "React"
    assert match_role("Backend Developer")["department"] == "Engineering"
    assert match_role("UX designer")["department"] == "Design"
    assert match_role("Chief Happiness Officer")["department"] == "General"
    assert clean_title("  qa automation engineer ") == "QA Automation Engineer"


def test_rules_job_writer_drafts_full_job_from_role_only(db, company):
    run = draft_job(db, "backend developer", interview_target=4, engine=AgentEngine(llm=NoLLM()))
    assert run.status == AgentRunStatus.COMPLETED and run.mode == "rules"
    job = db.get(Job, run.job_id)
    assert job.status == JobStatus.DRAFT  # never public without approval
    assert job.title == "Backend Developer" and job.level == "mid"
    assert job.salary_range == "₹12–20 LPA" and job.interview_target == 4
    assert "Python" in job.requirements and job.responsibilities
    for section in ("About Lumora Labs", "What you'll do", "What you'll bring", "What we offer", "Health insurance"):
        assert section in job.description
    assert [r.name for r in job.rounds] == ["Technical", "HR"]
    assert job.rounds[0].interviewer_name == "Arjun Mehta"        # tech lead runs the technical round
    assert job.rounds[1].interviewer_name == "Rahul Verma"        # HR partner runs the HR round
    assert "Backend Developer" in job.ad_short and len(job.ad_short) <= 500
    assert "hybrid in Bengaluru" in job.ad_short
    tools = [s.tool_name for s in run.steps if s.kind == "tool"]
    assert tools == ["get_company_profile", "get_salary_band", "list_team", "save_job_draft"]
    assert "publish it when it looks right" in run.summary


def test_senior_role_gets_senior_band_and_prefix(db, company):
    run = draft_job(db, "senior data scientist", engine=AgentEngine(llm=NoLLM()))
    job = db.get(Job, run.job_id)
    assert job.title == "Senior Data Scientist" and job.salary_range == "₹22–35 LPA"
    assert job.min_experience_years == 5 and job.department == "Data"


def test_intern_is_internship(db, company):
    job = db.get(Job, draft_job(db, "design intern", engine=AgentEngine(llm=NoLLM())).job_id)
    assert job.type == JobType.INTERNSHIP and job.salary_range == "₹40,000 per month"


def test_llm_job_writer_uses_model_choices(db, company):
    llm = ScriptedLLM([
        _call(1, "get_company_profile", {}),
        _call(2, "get_salary_band", {"level": "senior"}),
        _call(3, "list_team", {}),
        _call(4, "save_job_draft", {
            "title": "Senior Platform Engineer", "level": "senior", "department": "Engineering",
            "summary": "Help us keep things fast.", "responsibilities": ["Run the platform"],
            "must_have": ["AWS", "Docker"], "nice_to_have": ["Terraform"], "min_experience_years": 5,
            "salary_range": "₹22–35 LPA", "ad_short": "Join us!",
            "rounds": [{"name": "System design", "interviewer_email": "kavya.iyer@lumoralabs.example"},
                       {"name": "Culture chat"}]}),
        {"role": "assistant", "content": "Your Senior Platform Engineer draft is ready.", "tool_calls": []},
    ])
    run = draft_job(db, "platform engineer", engine=AgentEngine(llm=llm))
    assert run.mode == "llm" and run.status == AgentRunStatus.COMPLETED
    job = db.get(Job, run.job_id)
    assert job.title == "Senior Platform Engineer" and job.ad_short == "Join us!"
    assert [(r.name, r.interviewer_name) for r in job.rounds] == [
        ("System design", "Kavya Iyer"), ("Culture chat", "Rahul Verma")]
    assert run.summary == "Your Senior Platform Engineer draft is ready."


def test_draft_endpoint_and_job_fields(client, db, company):
    res = client.post("/api/v1/jobs/draft", json={"role": "Frontend developer", "interview_target": 3})
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["mode"] == "rules" and db.get(AgentRun, body["run_id"]).agent == "job_writer"
    job = client.get(f"/api/v1/jobs/{body['job_id']}").json()
    assert job["title"] == "Frontend Developer" and job["status"] == "draft"
    assert job["interview_target"] == 3 and job["rounds"][0]["interviewer_name"]
    assert client.post("/api/v1/jobs/draft", json={"role": " "}).status_code == 422


def test_rounds_can_be_replaced(client, db, company):
    job_id = client.post("/api/v1/jobs/draft", json={"role": "QA engineer"}).json()["job_id"]
    team = client.get("/api/v1/team").json()
    res = client.put(f"/api/v1/jobs/{job_id}/rounds", json=[
        {"name": "Testing exercise", "interviewer_id": team[0]["id"], "duration_minutes": 90},
        {"name": "Team chat", "duration_minutes": 5},
        {"name": "HR"},
    ])
    assert res.status_code == 200
    rounds = res.json()["rounds"]
    assert [r["name"] for r in rounds] == ["Testing exercise", "Team chat", "HR"]
    assert rounds[1]["duration_minutes"] == 15  # clamped to a sensible minimum
    assert client.put(f"/api/v1/jobs/{job_id}/rounds", json=[]).status_code == 422


def test_company_profile_and_team_crud(client, db, company):
    profile = client.get("/api/v1/company").json()
    assert profile["name"] == "Lumora Labs" and profile["salary_bands"]["mid"] == "₹12–20 LPA"
    profile["tagline"] = "Tiny team, huge heart"
    profile["benefits"] = ["Snacks", " "]
    saved = client.put("/api/v1/company", json=profile).json()
    assert saved["tagline"] == "Tiny team, huge heart" and saved["benefits"] == ["Snacks"]

    assert len(client.get("/api/v1/team").json()) == 3
    added = client.post("/api/v1/team", json={"full_name": "Meera Nair", "email": "Meera@Example.com",
                                               "title": "Designer"})
    assert added.status_code == 201 and added.json()["email"] == "meera@example.com"
    member_id = added.json()["id"]
    assert client.post("/api/v1/team", json={"full_name": "X", "email": "recruiter@example.com"}).status_code == 409
    upd = client.patch(f"/api/v1/team/{member_id}", json={"full_name": "Meera N", "email": "meera@example.com"})
    assert upd.json()["full_name"] == "Meera N"
    assert client.delete(f"/api/v1/team/{member_id}").status_code == 200
    assert len(client.get("/api/v1/team").json()) == 3


def test_old_demo_company_becomes_lumora(db):
    from app.models.models import Company
    db.add(Company(name="Acme Technologies", domain="acmetech.io"))
    db.commit()
    company = ensure_company_profile(db)
    assert company.name == "Lumora Labs" and company.tagline == "Small team, big ideas"
    company.tagline = "Custom"
    db.commit()
    assert ensure_company_profile(db).tagline == "Custom"  # never overwrites what someone set
