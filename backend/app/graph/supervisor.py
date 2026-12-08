import logging
from typing import Any, Callable, Dict, Optional, Tuple, TypedDict

from app.agents.specialized import SpecializedAgents
from app.core.llm import llm_client

logger = logging.getLogger(__name__)

try:  # LangGraph needs langchain-core >= 0.2.40 (see requirements.txt)
    from langgraph.graph import END, START, StateGraph
    LANGGRAPH_AVAILABLE = True
except Exception as _exc:  # pragma: no cover - depends on installed packages
    logger.warning("LangGraph unavailable (%s); supervisor runs its nodes sequentially", _exc)
    LANGGRAPH_AVAILABLE = False


AGENT_DESCRIPTIONS: Dict[str, str] = {
    "job_agent": "Create, list, update, publish or close job openings / requisitions.",
    "resume_screening_agent": "Screen resumes, score or rank candidates against a job, find the best matches.",
    "candidate_agent": "Look up candidate profiles, shortlists, the talent pool or pipeline stages.",
    "interview_agent": "Find interviewer availability, propose or schedule interviews.",
    "communication_agent": "Draft or send emails and messages to candidates.",
    "analytics_agent": "Hiring funnel, metrics, trends, reports and statistics.",
}

ROUTER_SYSTEM_PROMPT = (
    "You are the supervisor of an HR recruitment assistant. "
    "Choose the single specialist agent best suited to handle the HR manager's request."
)


class SupervisorState(TypedDict, total=False):
    user_message: str
    target_agent: str
    routing_method: str
    result: Dict[str, Any]


class SupervisorOrchestrator:
    """
    Supervisor agent: classifies the HR prompt's intent (LLM when GROQ_API_KEY is set,
    deterministic keyword rules otherwise), routes to the specialised agent through a
    LangGraph state graph, and passes approval flags back to the API.
    """

    AGENTS: Dict[str, Tuple[Callable[[str], Dict[str, Any]], str]] = {
        "job_agent": (SpecializedAgents.job_agent, "Job Management Agent"),
        "resume_screening_agent": (SpecializedAgents.resume_screening_agent, "Resume Screening Agent"),
        "interview_agent": (SpecializedAgents.interview_agent, "Interview Scheduling Agent"),
        "communication_agent": (SpecializedAgents.communication_agent, "Candidate Communication Agent"),
        "analytics_agent": (SpecializedAgents.analytics_agent, "Recruitment Analytics Agent"),
        "candidate_agent": (SpecializedAgents.candidate_agent, "Candidate Management Agent"),
    }

    _graph = None

    # ---- Intent classification -------------------------------------------------

    @staticmethod
    def route_intent(prompt: str) -> str:
        """Deterministic keyword routing (used offline and as the LLM fallback)."""
        p = prompt.lower()
        # High specificity priority checks
        if any(w in p for w in ["draft email", "draft interview", "invitation", "send email", "email", "communication"]):
            return "communication_agent"
        elif any(w in p for w in ["prepare interview", "schedule interview", "interview slot", "interview for", "available slot"]):
            return "interview_agent"
        elif any(w in p for w in ["screen", "find the best candidate", "matching candidate", "best candidate", "qualification score"]):
            return "resume_screening_agent"
        elif any(w in p for w in ["shortlist", "candidate", "applicant", "talent pool", "profile"]):
            return "candidate_agent"
        elif any(w in p for w in ["funnel", "analytics", "statistic", "metric", "trend", "report"]):
            return "analytics_agent"
        elif any(w in p for w in ["create a job", "create job", "job opening", "requisition", "opening for", "new job", "backend developer", "frontend developer", "role"]):
            return "job_agent"
        return "job_agent"

    @classmethod
    def classify_intent(cls, prompt: str) -> Tuple[str, str]:
        """Returns (agent_key, routing_method) where routing_method is 'llm' or 'keyword'."""
        label = llm_client.classify(prompt, AGENT_DESCRIPTIONS, ROUTER_SYSTEM_PROMPT)
        if label in cls.AGENTS:
            return label, "llm"
        return cls.route_intent(prompt), "keyword"

    # ---- Graph nodes -----------------------------------------------------------

    @classmethod
    def _route_node(cls, state: SupervisorState) -> SupervisorState:
        agent_key, method = cls.classify_intent(state["user_message"])
        return {"target_agent": agent_key, "routing_method": method}

    @classmethod
    def _make_agent_node(cls, agent_key: str) -> Callable[[SupervisorState], SupervisorState]:
        func, _ = cls.AGENTS[agent_key]

        def node(state: SupervisorState) -> SupervisorState:
            return {"result": func(state["user_message"])}

        return node

    @classmethod
    def build_graph(cls):
        graph = StateGraph(SupervisorState)
        graph.add_node("supervisor", cls._route_node)
        for key in cls.AGENTS:
            graph.add_node(key, cls._make_agent_node(key))
            graph.add_edge(key, END)
        graph.add_edge(START, "supervisor")
        graph.add_conditional_edges(
            "supervisor",
            lambda s: s["target_agent"],
            {key: key for key in cls.AGENTS},
        )
        return graph.compile()

    @classmethod
    def _run(cls, user_message: str) -> SupervisorState:
        if LANGGRAPH_AVAILABLE:
            if cls._graph is None:
                cls._graph = cls.build_graph()
            return cls._graph.invoke({"user_message": user_message})
        state: SupervisorState = {"user_message": user_message}
        state.update(cls._route_node(state))
        state.update(cls._make_agent_node(state["target_agent"])(state))
        return state

    # ---- Public entry point ----------------------------------------------------

    @classmethod
    def execute(cls, user_message: str) -> Dict[str, Any]:
        state = cls._run(user_message)
        result: Dict[str, Any] = state["result"]
        _, agent_name = cls.AGENTS[state["target_agent"]]

        return {
            "agent_used": agent_name,
            "routing_method": state["routing_method"],
            "reply": result["reply"],
            "response_type": result.get("response_type", "text"),
            "structured_data": result.get("structured_data"),
            "requires_approval": result.get("requires_approval", False),
            "approval_payload": result.get("approval_payload"),
        }
