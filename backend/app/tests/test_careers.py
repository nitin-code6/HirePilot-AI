from datetime import datetime, timedelta

import pytest

from app.api.v1 import careers as careers_api
from app.core.config import settings
from app.models.enums import AgentRunStatus, ApplicationStage, ApprovalStatus, JobStatus
from app.models.models import AgentMemory, AgentRun, Application, ApprovalRequest, EmailLog, Job, ScreeningReport
from app.services.company import ensure_company_profile, ensure_demo_team

RESUME = (b"Priya Sharma\npriya@example.com\nBackend engineer with 4 years of experience.\n"
          b"Skills: Python, FastAPI, PostgreSQL, REST APIs, Git, Docker\nBachelor of Technology\n")


@pytest.fixture()
def setup(db, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    careers_api._RECENT.clear()
    ensure_company_profile(db)
    ensure_demo_team(db)


def _draft(client, role="Backend Developer"):
    return client.post("/api/v1/jobs/draft", json={"role": role, "interview_target": 2}).json()["job_id"]


def _publish(client, db, job_id, edits=None):
    approval = db.query(ApprovalRequest).filter_by(job_id=job_id, tool_name="publish_job").one()
    res = client.post(f"/api/v1/approvals/{approval.id}/approve", json={"edited_payload": edits or {}})
    assert res.status_code == 200, res.text
    return res.json()


def _apply(client, slug, email="priya@example.com", name="Priya Sharma", src="linkedin", **extra):
    data = {"full_name": name, "email": email, "phone": "+91 98765 43210", "consent": "true",
            "note": "Excited to apply!", "src": src, **extra}
    files = {"resume": extra.pop("file", ("priya.txt", RESUME, "text/plain"))}
    return client.post(f"/api/v1/public/careers/jobs/{slug}/apply", data=data, files=files)


def test_draft_wakes_advertiser_which_asks_to_publish(client, db, setup):
    job_id = _draft(client)
    approval = db.query(ApprovalRequest).filter_by(job_id=job_id, tool_name="publish_job").one()
    assert approval.status == ApprovalStatus.PENDING and approval.action_type.value == "publish_job"
    assert "live on your careers page, Google Jobs" in approval.description
    assert "LinkedIn Jobs" in approval.description and "7 days" in approval.description
    run = db.get(AgentRun, approval.agent_run_id)
    assert run.agent == "advertiser" and run.trigger == "job_created" and run.status == AgentRunStatus.WAITING_APPROVAL
    assert db.get(Job, job_id).status == JobStatus.DRAFT
    # Asking again does not create a second approval
    assert client.post(f"/api/v1/jobs/{job_id}/publish-request").json()["approval_id"] == approval.id
    adv = client.get(f"/api/v1/jobs/{job_id}/advertising").json()
    assert adv["pending_approval"]["id"] == approval.id and adv["public_url"] is None


def test_approving_publishes_everywhere_with_recruiter_choices(client, db, setup):
    job_id = _draft(client)
    deadline = (datetime.utcnow() + timedelta(days=30)).date().isoformat()
    body = _publish(client, db, job_id, {"review_after_days": 10, "apply_deadline": deadline})
    assert body["execution_status"] == "completed"
    job = db.get(Job, job_id)
    assert job.status == JobStatus.PUBLISHED and job.slug == "backend-developer"
    assert job.review_after_days == 10 and job.apply_deadline.date().isoformat() == deadline
    assert sorted(p.channel for p in job.postings if p.status == "live") == ["indeed", "linkedin_jobs", "naukri"]
    assert db.query(AgentMemory).filter_by(job_id=job_id, agent="advertiser").count() == 1
    run = db.get(AgentRun, body["agent_run_id"])
    assert run.status == AgentRunStatus.COMPLETED and "live on 6 channels" in run.summary
    adv = client.get(f"/api/v1/jobs/{job_id}/advertising").json()
    assert adv["public_url"].endswith("/careers/backend-developer")
    assert "linkedin.com" in adv["share"]["linkedin"] and adv["pending_approval"] is None


def test_declining_keeps_job_private(client, db, setup):
    job_id = _draft(client)
    approval = db.query(ApprovalRequest).filter_by(job_id=job_id, tool_name="publish_job").one()
    client.post(f"/api/v1/approvals/{approval.id}/reject", json={"reason": "Not yet"})
    assert db.get(Job, job_id).status == JobStatus.DRAFT
    assert "stays a private draft" in db.get(AgentRun, approval.agent_run_id).summary
    assert client.get("/api/v1/public/careers").json()["jobs"] == []


def test_careers_pages_feed_and_google_data(client, db, setup):
    job_id = _draft(client)
    _publish(client, db, job_id)
    home = client.get("/api/v1/public/careers").json()
    assert home["company"]["name"] == "Lumora Labs" and [j["slug"] for j in home["jobs"]] == ["backend-developer"]
    page = client.get("/api/v1/public/careers/jobs/backend-developer").json()
    ld = page["jsonld"]
    assert ld["@type"] == "JobPosting" and ld["hiringOrganization"]["name"] == "Lumora Labs"
    assert ld["baseSalary"]["currency"] == "INR" and ld["baseSalary"]["value"]["minValue"] == 1200000
    assert ld["jobLocation"]["address"]["addressLocality"] == "Bengaluru"
    feed = client.get("/api/v1/public/careers/feed.xml")
    assert feed.headers["content-type"].startswith("application/xml")
    assert "<title><![CDATA[Backend Developer]]></title>" in feed.text and "src=feed" in feed.text
    assert client.get("/api/v1/public/careers/jobs/nope").status_code == 404


def test_apply_creates_candidate_confirms_and_screens(client, db, setup):
    job_id = _draft(client)
    _publish(client, db, job_id)
    res = _apply(client, "backend-developer")
    assert res.status_code == 201, res.text
    assert res.json()["message"].startswith("Thanks, Priya!")
    app = db.get(Application, res.json()["application_id"])
    assert app.source == "linkedin" and app.consent_at and app.cover_note == "Excited to apply!"
    assert app.candidate.phone == "+91 98765 43210"
    # Confirmation email: honest preview status because SMTP is not configured in tests
    mail = db.query(EmailLog).filter_by(kind="application_received", related_id=app.id).one()
    assert mail.status == "mock_sent" and "Thanks for applying, Priya!" in mail.body and "Lumora Labs" in mail.html_body
    # Screener woke up on its own
    run = db.query(AgentRun).filter_by(agent="screener", job_id=job_id).one()
    assert run.trigger == "application_received" and run.status == AgentRunStatus.COMPLETED
    assert app.stage == ApplicationStage.SCREENED and app.match_score >= 60
    assert db.query(ScreeningReport).filter_by(job_id=job_id).count() == 1
    assert "good match" in run.summary and "#1 of 1" in run.summary


def test_apply_problems_get_friendly_answers(client, db, setup):
    job_id = _draft(client)
    _publish(client, db, job_id)
    assert _apply(client, "backend-developer").status_code == 201
    dup = _apply(client, "backend-developer")
    assert dup.status_code == 409 and "already applied" in dup.json()["detail"]
    bad = _apply(client, "backend-developer", email="x@example.com", file=("cv.exe", b"MZ", "application/octet-stream"))
    assert bad.status_code == 422 and "PDF" in bad.json()["detail"]
    no_consent = client.post("/api/v1/public/careers/jobs/backend-developer/apply",
                             data={"full_name": "A B", "email": "ab@example.com"},
                             files={"resume": ("cv.txt", RESUME, "text/plain")})
    assert no_consent.status_code == 422 and "agree" in no_consent.json()["detail"]
    bot = _apply(client, "backend-developer", email="bot@example.com", website="http://spam")
    assert bot.status_code == 201 and db.query(Application).count() == 1  # quietly ignored


def test_apply_rate_limit(client, db, setup):
    job_id = _draft(client)
    _publish(client, db, job_id)
    codes = [_apply(client, "backend-developer", email=f"p{i}@example.com", name=f"Person {i}").status_code
             for i in range(6)]
    assert codes[:5] == [201] * 5 and codes[5] == 429


def test_closed_or_expired_jobs_are_not_public(client, db, setup):
    job_id = _draft(client)
    _publish(client, db, job_id)
    job = db.get(Job, job_id)
    job.apply_deadline = datetime.utcnow() - timedelta(days=1)
    db.commit()
    assert client.get("/api/v1/public/careers").json()["jobs"] == []
    assert _apply(client, "backend-developer").status_code == 404


def test_salary_parser():
    assert careers_api.parse_salary("₹40,000 per month")["value"] == {"@type": "QuantitativeValue",
                                                                       "unitText": "MONTH", "value": 40000.0}
    assert careers_api.parse_salary("$140,000 - $175,000")["currency"] == "USD"
    assert careers_api.parse_salary(None) is None


def test_email_failures_are_reported_honestly(monkeypatch):
    from app.integrations import providers

    monkeypatch.setattr(settings, "SMTP_USERNAME", "team@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "app-password")

    class Broken:
        def __init__(self, *a, **k):
            raise OSError("connection refused")

    monkeypatch.setattr(providers.smtplib, "SMTP", Broken)
    res = providers.EmailService.send_email("a@example.com", "Hi", "Body", html="<p>Body</p>")
    assert res["status"] == "failed" and "connection refused" in res["error"]

    sent = []

    class Fake:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self): pass
        def login(self, u, p): sent.append(("login", u))
        def send_message(self, msg): sent.append(msg)

    monkeypatch.setattr(providers.smtplib, "SMTP", Fake)
    res = providers.EmailService.send_email("a@example.com", "Invite", "Body", html="<p>Body</p>",
                                            attachments=[("invite.ics", b"BEGIN:VCALENDAR\nEND:VCALENDAR", "text/calendar")])
    assert res["status"] == "sent"
    msg = sent[-1]
    assert "Lumora Labs Hiring" in msg["From"] and "team@gmail.com" in msg["From"]
    assert any(p.get_filename() == "invite.ics" for p in msg.iter_attachments())


def test_old_published_jobs_get_a_public_address(client, db, setup):
    from app.agents.team.advertiser import ensure_public_slugs
    old = Job(title="Senior Backend Engineer (Python / FastAPI)", description="Old job", status=JobStatus.PUBLISHED)
    db.add(old)
    db.commit()
    assert ensure_public_slugs(db) == 1
    assert old.slug == "senior-backend-engineer-python-fastapi" and old.published_at
    assert [j["slug"] for j in client.get("/api/v1/public/careers").json()["jobs"]] == [old.slug]
