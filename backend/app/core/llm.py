import json
import logging
from typing import Dict, List, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


class LLMClient:
    """
    Groq chat-completions client (OpenAI-compatible HTTP API, via httpx).

    When no API key is configured, or a call fails, methods return None so callers
    can fall back to deterministic logic instead of acting on a fake response.
    """

    def __init__(self, api_key: Optional[str] = None, model: str = "llama-3.3-70b-versatile", timeout: float = 15.0):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout

    @property
    def available(self) -> bool:
        return bool(self.api_key)

    def chat(self, messages: List[Dict[str, str]], temperature: float = 0.0, max_tokens: int = 512,
             json_mode: bool = False) -> Optional[str]:
        if not self.available:
            return None
        body = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        try:
            resp = httpx.post(
                GROQ_CHAT_URL,
                headers={"Authorization": f"Bearer {self.api_key}"},
                json=body,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]
        except Exception as exc:  # network, auth, rate limit, malformed response
            logger.warning("LLM call failed (%s); falling back to deterministic logic", type(exc).__name__)
            return None

    def complete(self, prompt: str) -> Optional[str]:
        return self.chat([{"role": "user", "content": prompt}])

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


llm_client = LLMClient(api_key=settings.GROQ_API_KEY, model=settings.GROQ_MODEL)
