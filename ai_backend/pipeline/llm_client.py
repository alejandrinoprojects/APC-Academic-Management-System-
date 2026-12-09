"""
OpenAI-compatible HTTP client for local llama-server (Qwen3.5-2B Vulkan).
Zero third-party dependencies (uses urllib.request).
"""
from __future__ import annotations

import base64
import json
import re
import time
import urllib.error
import urllib.request
from typing import Any

from ai_backend.config import LLM_MODEL_ALIAS, LLM_SERVER_URL


def png_bytes_to_data_url(png_bytes: bytes, mime: str = "image/png") -> str:
    return f"data:{mime};base64," + base64.b64encode(png_bytes).decode("ascii")


def parse_json_strict(raw: str) -> tuple[dict[str, Any] | None, str | None]:
    """Parse a JSON object from LLM output, stripping markdown fences if present."""
    text = (raw or "").strip()
    if not text:
        return None, "Empty model response"

    # Strip ```json ... ``` wrapper if present
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)

    try:
        obj = json.loads(text)
        if isinstance(obj, dict):
            return obj, None
        return None, f"Expected JSON object, got {type(obj).__name__}"
    except Exception:
        pass

    # Fallback: locate outermost {...}
    m = re.search(r"\{[\s\S]*\}", text)
    if m:
        try:
            obj = json.loads(m.group(0))
            if isinstance(obj, dict):
                return obj, None
        except Exception as exc:
            return None, f"JSON parse error: {exc}"
    return None, "No JSON object found in model output"


class LocalLLMClient:
    def __init__(
        self,
        base_url: str = LLM_SERVER_URL,
        model: str = LLM_MODEL_ALIAS,
        timeout: int = 180,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    def health(self) -> dict[str, Any]:
        for path in ("/health", "/v1/models"):
            try:
                req = urllib.request.Request(f"{self.base_url}{path}")
                with urllib.request.urlopen(req, timeout=3) as resp:
                    body = resp.read().decode("utf-8", errors="replace")
                    return {"online": resp.status == 200, "endpoint": self.base_url, "raw": body[:200]}
            except Exception:
                continue
        return {"online": False, "endpoint": self.base_url}

    def chat_completions(
        self,
        messages: list[dict[str, Any]],
        *,
        temperature: float = 0.0,
        max_tokens: int = 1600,
        json_mode: bool = False,
        enable_thinking: bool = False,
        model: str | None = None,
    ) -> tuple[dict[str, Any], float]:
        payload: dict[str, Any] = {
            "model": model or self.model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "chat_template_kwargs": {"enable_thinking": enable_thinking},
            "messages": messages,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        req = urllib.request.Request(
            f"{self.base_url}/v1/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        t0 = time.time()
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data, round(time.time() - t0, 2)

    def extract_json(
        self,
        messages: list[dict[str, Any]],
        *,
        max_tokens: int = 1600,
        json_mode: bool = True,
    ) -> tuple[dict[str, Any] | None, str, float, str | None]:
        data, sec = self.chat_completions(
            messages,
            temperature=0.0,
            max_tokens=max_tokens,
            json_mode=json_mode,
            enable_thinking=False,
        )
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        raw = (msg.get("content") or "").strip()
        if not raw:
            raw = (msg.get("reasoning_content") or "").strip()
        parsed, err = parse_json_strict(raw)
        return parsed, raw, sec, err
