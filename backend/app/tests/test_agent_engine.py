import json

import app.models.models  # noqa: F401
from app.agents.engine import AGENTS, AgentEngine, AgentSpec, Finish, Tool, ToolCall, recall, register, remember
from app.tests.agent_fixtures import CALLS
from app.models.enums import AgentRunStatus, ApprovalStatus
from app.models.models import AgentRun, ApprovalRequest


class NoLLM:
    available = False

    def chat_with_tools(self, *a, **k):
        return None


class ScriptedLLM:
    """Replays a fixed list of assistant replies and records the messages it was sent."""
    available = True

    def __init__(self, replies):
        self.replies = list(replies)
        self.seen = []

    def chat_with_tools(self, messages, tools, **kw):
        self.seen.append(json.loads(json.dumps(messages)))
        return self.replies.pop(0) if self.replies else None


def _call(id_, name, args, content=None):
    return {"role": "assistant", "content": content,
            "tool_calls": [{"id": id_, "type": "function",
                            "function": {"name": name, "arguments": json.dumps(args)}}]}


def setup_function():
    CALLS.clear()


def test_rules_run_pauses_at_gate_and_resumes_on_approval(db):
    eng = AgentEngine(llm=NoLLM())
    run = eng.start(db, "test_agent", "Count and announce", job_id="job-1")

    assert run.mode == "rules"
    assert run.status == AgentRunStatus.WAITING_APPROVAL
    assert CALLS == [("count", 4)]  # gated tool has NOT run
    approval = db.query(ApprovalRequest).one()
    assert approval.agent_run_id == run.id and approval.tool_name == "announce" and approval.job_id == "job-1"
    assert approval.status == ApprovalStatus.PENDING
    assert [s.kind for s in run.steps] == ["thought", "thought", "tool", "waiting"]

    run = eng.resume(db, run.id, approved=True)
    assert run.status == AgentRunStatus.COMPLETED
    assert CALLS == [("count", 4), ("announce", "total is 8")]
    assert run.summary == "Counted and announced."
    assert [s.kind for s in run.steps][-2:] == ["approved", "done"]


def test_edits_are_applied_on_approval(db):
    eng = AgentEngine(llm=NoLLM())
    run = eng.start(db, "test_agent", "Count and announce")
    eng.resume(db, run.id, approved=True, edits={"message": "edited text", "evil": "ignored"})
    assert CALLS[-1] == ("announce", "edited text")


def test_decline_skips_tool_and_agent_adapts(db):
    eng = AgentEngine(llm=NoLLM())
    run = eng.start(db, "test_agent", "Count and announce")
    run = eng.resume(db, run.id, approved=False, note="not today")
    assert run.status == AgentRunStatus.COMPLETED
    assert ("announce", "total is 8") not in CALLS
    assert run.summary.startswith("The recruiter said no")
    assert any(s.kind == "declined" and "not today" in s.text for s in run.steps)


def test_resume_is_a_noop_when_not_waiting(db):
    eng = AgentEngine(llm=NoLLM())
    run = eng.start(db, "test_agent", "Count and announce")
    eng.resume(db, run.id, approved=True)
    again = eng.resume(db, run.id, approved=True)
    assert again.status == AgentRunStatus.COMPLETED
    assert CALLS.count(("announce", "total is 8")) == 1


def test_step_limit_stops_runaway_agent(db):
    run = AgentEngine(llm=NoLLM()).start(db, "looper", "Loop forever")
    assert run.status == AgentRunStatus.COMPLETED
    assert len(CALLS) == 3
    assert "stopped after 3 steps" in run.summary


def test_llm_mode_uses_tool_calls_and_resumes_conversation(db):
    llm = ScriptedLLM([
        _call("c1", "count", {"n": 5}, content="Let me count first."),
        _call("c2", "announce", {"message": "ten"}),
        {"role": "assistant", "content": "All done: announced ten.", "tool_calls": []},
    ])
    eng = AgentEngine(llm=llm)
    run = eng.start(db, "test_agent", "Count and announce")
    assert run.mode == "llm" and run.status == AgentRunStatus.WAITING_APPROVAL
    assert CALLS == [("count", 5)]
    assert any(s.kind == "thought" and s.text == "Let me count first." for s in run.steps)

    run = eng.resume(db, run.id, approved=True)
    assert run.status == AgentRunStatus.COMPLETED and run.summary == "All done: announced ten."
    # The model saw both tool results, in order, matched to its call ids
    tool_msgs = [m for m in llm.seen[-1] if m["role"] == "tool"]
    assert [m["tool_call_id"] for m in tool_msgs] == ["c1", "c2"]
    assert json.loads(tool_msgs[0]["content"])["total"] == 10


def test_llm_unknown_tool_and_bad_args_are_reported_not_run(db):
    llm = ScriptedLLM([
        _call("c1", "delete_everything", {}),
        _call("c2", "announce", {}),  # missing required "message"
        {"role": "assistant", "content": "Giving up.", "tool_calls": []},
    ])
    run = AgentEngine(llm=llm).start(db, "test_agent", "Try bad things")
    assert run.status == AgentRunStatus.COMPLETED
    assert CALLS == []
    assert db.query(ApprovalRequest).count() == 0
    assert sum(1 for s in run.steps if s.kind == "error") == 2


def test_llm_failure_mid_run_falls_back_to_rules(db):
    llm = ScriptedLLM([_call("c1", "count", {"n": 4})])  # then returns None
    run = AgentEngine(llm=llm).start(db, "test_agent", "Count and announce")
    assert run.mode == "rules"
    assert run.status == AgentRunStatus.WAITING_APPROVAL
    assert any("built-in rules" in s.text for s in run.steps)


def test_tool_exception_is_recorded_and_run_continues(db):
    def boom(ctx):
        raise RuntimeError("disk full")

    register(AgentSpec(name="fragile", label="Fragile", system_prompt="",
                       tools=[Tool("boom", "explodes", {"type": "object", "properties": {}}, boom)],
                       policy=lambda v: Finish("Handled it.") if v.done("boom") else ToolCall("boom")))
    run = AgentEngine(llm=NoLLM()).start(db, "fragile", "Try it")
    assert run.status == AgentRunStatus.COMPLETED
    err = next(s for s in run.steps if s.kind == "error")
    assert "disk full" in err.tool_output["error"]


def test_memory_is_recalled_into_llm_prompt(db):
    remember(db, "job-9", "advertiser", "Posting on LinkedIn brought 3 good matches.", kind="outcome")
    db.commit()
    assert [m.text for m in recall(db, "job-9")] == ["Posting on LinkedIn brought 3 good matches."]
    llm = ScriptedLLM([{"role": "assistant", "content": "Nothing to do.", "tool_calls": []}])
    AgentEngine(llm=llm).start(db, "test_agent", "Think", job_id="job-9")
    assert "LinkedIn brought 3 good matches" in llm.seen[0][0]["content"]


def test_registry_contains_test_agents():
    assert {"test_agent", "looper"} <= set(AGENTS)
    assert AgentRun.__tablename__ == "agent_runs"
