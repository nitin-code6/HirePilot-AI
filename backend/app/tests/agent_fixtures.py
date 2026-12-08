"""A tiny agent used by the engine and API tests."""
from app.agents.engine import AgentSpec, Approval, Finish, Tool, ToolCall, register

CALLS = []


def _count(ctx, n: int = 3):
    CALLS.append(("count", n))
    return {"ok": True, "total": n * 2}


def _announce(ctx, message: str):
    CALLS.append(("announce", message))
    return {"ok": True, "sent": message}


def _policy(view):
    if not view.done("count"):
        return ToolCall("count", {"n": 4}, thought="First I'll count.")
    if not view.done("announce"):
        return ToolCall("announce", {"message": f"total is {view.last('count')['output']['total']}"})
    if view.last("announce")["status"] == "declined":
        return Finish("The recruiter said no, so nothing was announced.")
    return Finish("Counted and announced.")


TOOLS = [
    Tool("count", "Count things", {"type": "object", "properties": {"n": {"type": "integer"}}}, _count,
         label=lambda a, o: f"Counted to {o['total']}."),
    Tool("announce", "Tell everyone", {"type": "object", "properties": {"message": {"type": "string"}},
                                       "required": ["message"]}, _announce, gated=True,
         approval=lambda ctx, a: Approval(title="Send the announcement", description=a["message"])),
]

register(AgentSpec(name="test_agent", label="Test agent", system_prompt="You test things.",
                   tools=TOOLS, policy=_policy))
register(AgentSpec(name="looper", label="Looper", system_prompt="", tools=TOOLS,
                   policy=lambda v: ToolCall("count", {"n": 1}), max_steps=3))
