from datetime import datetime, timedelta

import pytest

from app.agents.scheduler import run_due_checks
from app.api.v1 import careers as careers_api
from app.core.config import settings
from app.models.enums import AgentRunStatus, ApprovalStatus, JobStatus
from app.models.models import AgentMemory, AgentRun, ApprovalRequest, Job
from app.services.company import ensure_company_profile, ensure_demo_team

STRONG = (b"Skills: Python, FastAPI, PostgreSQL, REST APIs, Git, Docker\n5 years of experience\nBachelor degree\n")
WEAK = b"Skills: Photoshop, Illustrator\n1 year of experience\n"


@pytest.fixture()
def setup(db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    careers_api._RECENT.clear()
    ensure_company_profile(db)
    ensure_demo_team(db)


def _live_job(client, db, target=2, channels=None):
    job_id = client.post("/api/v1/jobs/draft", json={"role": "Backend Developer", "interview_target": target}).json()["job_id"]
    approval = db.query(ApprovalRequest).filter_by(job_id=job_id, tool_name="publish_job").one()
    edits = {"channels": channels} if channels else {}
    assert client.post(f"/api/v1/approvals/{approval.id}/approve", json={"edited_payload": edits}).status_code == 200
    return db.get(Job, job_id)


def _apply(client, slug, i, resume=STRONG):
    careers_api._RECENT.clear()
    res = client.post(f"/api/v1/public/careers/jobs/{slug}/apply",
                      data={"full_name": f"Person {i}", "email": f"p{i}@example.com", "consent": "true"},
                      files={"resume": ("cv.txt", resume, "text/plain")})
    assert res.status_code == 201, res.text


def _age(db, job, days):
    """Pretend the job went live `days` ago."""
    job.published_at = datetime.utcnow() - timedelta(days=days)
    job.last_health_check_at = None
    db.commit()


def test_check_day_with_few_matches_proposes_a_rewrite_then_learns(client, db, setup):
    job = _live_job(client, db, target=2, channels=["careers", "google", "feed", "linkedin_jobs"])
    job.requirements = ["Python", "FastAPI", "PostgreSQL", "REST APIs", "Git", "Kafka", "Rust"]
    job.min_experience_years, job.salary_range = 8, None
    db.commit()
    _apply(client, job.slug, 1, WEAK)
    assert run_due_checks(db)["check_day_reached"] == []  # not due yet
    _age(db, job, 8)

    started = run_due_checks(db)["check_day_reached"]
    assert len(started) == 1
    run = db.get(AgentRun, started[0])
    assert run.trigger == "check_day_reached" and run.status == AgentRunStatus.WAITING_APPROVAL
    approval = db.query(ApprovalRequest).filter_by(job_id=job.id, tool_name="revise_job_ad").one()
    assert approval.action_type.value == "revise_job_ad"
    assert "0 good matches" in approval.description and "6" in approval.description
    changes = " ".join(approval.payload["changes"])
    assert "₹12–20 LPA" in changes and "5 must-have" in changes and "3 years" in changes and "Indeed" in changes
    # While it waits for a decision, the scheduler doesn't start another check
    assert run_due_checks(db)["check_day_reached"] == []

    assert client.post(f"/api/v1/approvals/{approval.id}/approve").json()["execution_status"] == "completed"
    db.expire_all()
    job = db.get(Job, job.id)
    assert job.requirements == ["Python", "FastAPI", "PostgreSQL", "REST APIs", "Git"]
    assert job.preferred_skills[:2] == ["Kafka", "Rust"] and job.min_experience_years == 3
    assert job.salary_range == "₹12–20 LPA" and "Salary: ₹12–20 LPA" in job.description
    assert {p.channel for p in job.postings if p.status == "live"} == {"linkedin_jobs", "indeed", "naukri"}
    assert db.get(AgentRun, run.id).status == AgentRunStatus.COMPLETED

    # More people apply after the rewrite; on the next check the agent records what changed
    _apply(client, job.slug, 2)
    _apply(client, job.slug, 3)
    job.last_health_check_at = datetime.utcnow() - timedelta(days=8)
    db.commit()
    run_due_checks(db)
    lesson = db.query(AgentMemory).filter_by(job_id=job.id, kind="lesson").one()
    assert "applicants went from 1 to 3" in lesson.text and "good matches from 0 to 2" in lesson.text


def test_healthy_job_needs_no_changes(client, db, setup):
    job = _live_job(client, db, target=1)
    for i in range(3):
        _apply(client, job.slug, i)
    res = client.post(f"/api/v1/jobs/{job.id}/check-now").json()
    assert res["status"] == "completed" and "doing well" in res["summary"]
    assert db.query(ApprovalRequest).filter_by(job_id=job.id, tool_name="revise_job_ad").count() == 0


def test_plenty_of_good_matches_suggests_closing_once(client, db, setup):
    job = _live_job(client, db, target=1)
    for i in range(6):
        _apply(client, job.slug, i)
    closes = db.query(ApprovalRequest).filter_by(job_id=job.id, tool_name="close_job").all()
    assert len(closes) == 1 and "plenty of good people" in closes[0].title  # asked once, not on every application
    assert client.post(f"/api/v1/approvals/{closes[0].id}/approve").status_code == 200
    db.expire_all()
    job = db.get(Job, job.id)
    assert job.status == JobStatus.CLOSED and all(p.status == "closed" for p in job.postings)
    assert client.get("/api/v1/public/careers").json()["jobs"] == []


def test_declined_close_is_not_asked_again(client, db, setup):
    job = _live_job(client, db, target=1)
    for i in range(5):
        _apply(client, job.slug, i)
    close = db.query(ApprovalRequest).filter_by(job_id=job.id, tool_name="close_job").one()
    client.post(f"/api/v1/approvals/{close.id}/reject", json={})
    _apply(client, job.slug, 9)
    assert db.query(ApprovalRequest).filter_by(job_id=job.id, tool_name="close_job").count() == 1
    assert db.get(Job, job.id).status == JobStatus.PUBLISHED


def test_deadline_closes_without_approval(client, db, setup):
    job = _live_job(client, db)
    job.apply_deadline = datetime.utcnow() - timedelta(hours=1)
    db.commit()
    started = run_due_checks(db)["deadline_passed"]
    assert len(started) == 1
    run = db.get(AgentRun, started[0])
    assert run.status == AgentRunStatus.COMPLETED and run.trigger == "deadline_passed"
    assert db.get(Job, job.id).status == JobStatus.CLOSED
    assert db.query(ApprovalRequest).filter_by(job_id=job.id, status=ApprovalStatus.PENDING).count() == 0


def test_deadline_tool_refuses_early_close(client, db, setup):
    from app.agents.engine import ToolContext
    from app.agents.team.advertiser import close_job_on_deadline
    job = _live_job(client, db)
    job.apply_deadline = datetime.utcnow() + timedelta(days=3)
    db.commit()
    run = AgentRun(agent="advertiser", goal="x", job_id=job.id, context={}, state={})
    db.add(run)
    db.commit()
    assert close_job_on_deadline(ToolContext(db=db, run=run))["ok"] is False
    assert db.get(Job, job.id).status == JobStatus.PUBLISHED


def test_check_now_rules(client, db, setup):
    draft = client.post("/api/v1/jobs/draft", json={"role": "QA Engineer"}).json()["job_id"]
    assert client.post(f"/api/v1/jobs/{draft}/check-now").status_code == 400
    assert client.post("/api/v1/agents/checks/run").json()["message"] == "Nothing is due right now."
    adv = client.get(f"/api/v1/jobs/{_live_job(client, db).id}/advertising").json()
    assert adv["next_check_on"] and adv["good_matches_wanted"] == 6
