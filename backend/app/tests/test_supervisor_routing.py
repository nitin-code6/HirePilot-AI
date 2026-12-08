from unittest.mock import patch

import pytest

from app.core.llm import LLMClient
from app.graph import supervisor as sup
from app.graph.supervisor import SupervisorOrchestrator


def test_llm_label_is_used_when_valid():
    with patch.object(sup.llm_client, "classify", return_value="analytics_agent"):
        assert SupervisorOrchestrator.classify_intent("How are we doing this quarter?") == ("analytics_agent", "llm")


def test_falls_back_to_keywords_when_llm_unavailable():
    with patch.object(sup.llm_client, "classify", return_value=None):
        assert SupervisorOrchestrator.classify_intent("Draft an interview invitation email") == (
            "communication_agent",
            "keyword",
        )


def test_unknown_llm_label_is_rejected():
    client = LLMClient(api_key="test-key")
    with patch.object(client, "chat", return_value='{"label": "delete_everything_agent"}'):
        assert client.classify("x", sup.AGENT_DESCRIPTIONS, "sys") is None
    with patch.object(client, "chat", return_value='{"label": "job_agent"}'):
        assert client.classify("x", sup.AGENT_DESCRIPTIONS, "sys") == "job_agent"


def test_client_without_key_makes_no_call():
    client = LLMClient(api_key=None)
    with patch("app.core.llm.httpx.post") as post:
        assert client.complete("hello") is None
        post.assert_not_called()


@pytest.mark.parametrize("use_graph", [True, False])
def test_execute_dispatches_to_routed_agent(use_graph):
    if use_graph and not sup.LANGGRAPH_AVAILABLE:
        pytest.skip("LangGraph not importable in this environment")

    fake_result = {"reply": "ok", "requires_approval": False}
    agents = dict(SupervisorOrchestrator.AGENTS)
    agents["analytics_agent"] = (lambda msg: fake_result, "Recruitment Analytics Agent")

    with patch.object(SupervisorOrchestrator, "AGENTS", agents), \
         patch.object(SupervisorOrchestrator, "_graph", None), \
         patch.object(sup, "LANGGRAPH_AVAILABLE", use_graph), \
         patch.object(sup.llm_client, "classify", return_value="analytics_agent"):
        out = SupervisorOrchestrator.execute("anything")

    assert out["agent_used"] == "Recruitment Analytics Agent"
    assert out["routing_method"] == "llm"
    assert out["reply"] == "ok"
    assert out["requires_approval"] is False
