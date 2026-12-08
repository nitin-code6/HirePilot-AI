"""
LLM access for HirePilot agents.

Agents talk to a small provider interface (`get_llm()`), so the model vendor is a
setting (`LLM_PROVIDER`), not something agent code knows about. Today the only
provider is Groq (OpenAI-compatible chat completions with tool calling).

When no API key is configured, or a call fails, methods return None so callers
fall back to deterministic logic instead of acting on a fake response.
"""
import json
import logging
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


class LLMClient:
    """Groq chat-completions client (OpenAI-compatible HTTP API, via httpx)."""

    provider = "groq"

    def __init__(self, api_key: Optional[str] = None, model: str = "llama-3.3-70b-versatile", timeout: float = 30.0):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout

    @property
    def available(self) -> bool:
        return bool(self.api_key)

    def _post(self, body: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if not self.available:
            return None
        try:
            resp = httpx.post(
                GROQ_CHAT_URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json=body,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]
        except Exception as exc:  # network, auth, rate limit, malformed response
            logger.warning("LLM call failed (%s); falling back to deterministic logic", type(exc).__name__)
            return None

    def chat(self, messages: List[Dict[str, Any]], temperature: float = 0.0, max_tokens: int = 512,
             json_mode: bool = False) -> Optional[str]:
        body: Dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        message = self._post(body)
        return message.get("content") if message else None

    def chat_with_tools(self, messages: List[Dict[str, Any]], tools: List[Dict[str, Any]],
                        temperature: float = 0.1, max_tokens: int = 1500) -> Optional[Dict[str, Any]]:
        """
        One step of a tool-calling conversation.

        Returns the assistant message dict: {"content": str|None, "tool_calls": [...]}, where each
        tool call is {"id", "type": "function", "function": {"name", "arguments": <json string>}}.
        Returns None if the provider is unavailable or the call failed.
        """
        body = {
            "model": self.model,
            "messages": messages,
            "tools": [{"type": "function", "function": t} for t in tools],
            "tool_choice": "auto",
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        message = self._post(body)
        if message is None:
            return None
        return {
            "role": "assistant",
            "content": message.get("content"),
            "tool_calls": message.get("tool_calls") or [],
        }

    def complete(self, prompt: str) -> Optional[str]:
        return self.chat([{"role": "user", "content": prompt}])

    def complete_json(self, system: str, user: str, max_tokens: int = 1200) -> Optional[Dict[str, Any]]:
        """Ask for a JSON object. Returns the parsed dict, or None when unavailable or unparseable."""
        raw = self.chat(
            [{"role": "system", "content": system + "\n\nReply with one JSON object only."},
             {"role": "user", "content": user}],
            temperature=0.3, max_tokens=max_tokens, json_mode=True,
        )
        if not raw:
            return None
        try:
            data = json.loads(raw)
        except ValueError:
            return None
        return data if isinstance(data, dict) else None

    def classify(self, text: str, labels: Dict[str, str], system: str) -> Optional[str]:
        """Pick one label for `text`. Returns None if unavailable or the answer is not a known label."""
        label_lines = "\n".join(f"- {k}: {v}" for k, v in labels.items())
        raw = self.chat(
            [
                {"role": "system", "content": f"{system}\n\nLabels:\n{label_lines}\n\n"
                                              'Reply with JSON only: {"label": "<one label>"}'},
                {"role": "user", "content": text},
            ],
            max_tokens=50,
            json_mode=True,
        )
        if not raw:
            return None
        try:
            label = json.loads(raw).get("label", "").strip()
        except (ValueError, AttributeError):
            label = raw.strip().strip('"')
        return label if label in labels else None


def _build_client() -> LLMClient:
    provider = (settings.LLM_PROVIDER or "groq").lower()
    if provider != "groq":
        logger.warning("Unknown LLM_PROVIDER %r; using groq", provider)
    return LLMClient(api_key=settings.GROQ_API_KEY, model=settings.GROQ_MODEL)


llm_client = _build_client()


def get_llm() -> LLMClient:
    """The configured LLM provider (check `.available` before relying on it)."""
    return llm_client
