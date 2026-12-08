from app.agents.engine import engine
from app.models.enums import AgentRunStatus
from app.models.models import AgentRun, ApprovalRequest
from app.tests import agent_fixtures as t  # registers test_agent


def _start(db):
    t.CALLS.clear()
    return engine.start(db, "test_agent", "Count and announce", job_id="job-api")


def test_runs_list_and_detail_show_the_diary(client, db):
    run = _start(db)
    runs = client.get("/api/v1/agents/runs", params={"job_id": "job-api"}).json()
    assert len(runs) == 1 and runs[0]["status"] == "waiting_approval"
    assert runs[0]["agent_label"] == "Test agent" and runs[0]["waiting_approval_id"]
    detail = client.get(f"/api/v1/agents/runs/{run.id}").json()
    assert [s["kind"] for s in detail["steps"]] == ["thought", "thought", "tool", "waiting"]
    assert client.get("/api/v1/agents/runs/nope").status_code == 404


def test_approving_agent_request_runs_tool_and_finishes_run(client, db):
    run = _start(db)
    approval = db.query(ApprovalRequest).filter_by(agent_run_id=run.id).one()
    res = client.post(f"/api/v1/approvals/{approval.id}/approve",
                      json={"edited_payload": {"message": "hello team"}})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["status"] == "approved" and body["execution_status"] == "completed"
    assert body["result_log"]["sent"] == "hello team"
    db.expire_all()
    assert db.get(AgentRun, run.id).status == AgentRunStatus.COMPLETED
    assert ("announce", "hello team") in t.CALLS
    # deciding twice is refused
    assert client.post(f"/api/v1/approvals/{approval.id}/approve").status_code == 400


def test_rejecting_agent_request_skips_tool(client, db):
    run = _start(db)
    approval = db.query(ApprovalRequest).filter_by(agent_run_id=run.id).one()
    res = client.post(f"/api/v1/approvals/{approval.id}/reject", json={"reason": "wrong wording"})
    assert res.status_code == 200
    assert res.json()["status"] == "rejected"
    db.expire_all()
    run = db.get(AgentRun, run.id)
    assert run.status == AgentRunStatus.COMPLETED and "said no" in run.summary
    assert not any(c[0] == "announce" for c in t.CALLS)


def test_status_reports_rules_mode_without_keys(client):
    s = client.get("/api/v1/agents/status").json()
    assert s["ai_mode"] == "rules" and s["email_mode"] == "preview"
    assert "built-in rules" in s["ai_message"] and "SMTP" in s["email_message"]
