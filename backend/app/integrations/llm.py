"""LLM integration client supporting OpenAI-compatible APIs and Google Gemini.

Reads API keys strictly from environment-backed Settings. If no key is configured,
is_llm_configured() returns False so callers can fall back to clearly labelled
demo extractive processing (never presenting fake AI output as real AI output).
"""

import json
import logging
import re
from dataclasses import dataclass

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)

LLM_TIMEOUT = httpx.Timeout(90.0, connect=15.0)


class LLMError(Exception):
    """Base error for LLM API calls."""


class LLMNotConfiguredError(LLMError):
    """No LLM API key is configured."""


class LLMProviderError(LLMError):
    """The configured LLM provider failed or returned unusable output."""


@dataclass(frozen=True)
class LLMResult:
    text: str
    model_name: str
    provider: str


def active_llm_provider() -> tuple[str, str] | None:
    """Return (provider, model_name) if configured, or None."""
    s = get_settings()
    pref = (s.llm_provider or "auto").strip().lower()
    if pref == "none":
        return None
    if pref == "openai":
        return ("openai", s.openai_model) if s.openai_api_key.strip() else None
    if pref == "gemini":
        return ("gemini", s.gemini_model) if s.gemini_api_key.strip() else None

    # auto: prefer OpenAI if set, else Gemini
    if s.openai_api_key.strip():
        return ("openai", s.openai_model)
    if s.gemini_api_key.strip():
        return ("gemini", s.gemini_model)
    return None


def is_llm_configured() -> bool:
    return active_llm_provider() is not None


def _strip_code_fences(raw: str) -> str:
    cleaned = raw.strip()
    match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return cleaned


def parse_json_response(raw: str) -> dict | list:
    """Extract JSON object or array from an LLM response."""
    cleaned = _strip_code_fences(raw)
    try:
        return json.loads(cleaned)
    except ValueError:
        # Try locating the first {...} or [...] block if the model added surrounding prose.
        for start_ch, end_ch in (("{", "}"), ("[", "]")):
            start = cleaned.find(start_ch)
            end = cleaned.rfind(end_ch)
            if start != -1 and end > start:
                try:
                    return json.loads(cleaned[start : end + 1])
                except ValueError:
                    continue
        raise LLMProviderError("LLM returned invalid JSON output.") from None


async def _call_openai(
    client: httpx.AsyncClient,
    *,
    system_prompt: str,
    user_prompt: str,
    json_mode: bool,
    temperature: float,
) -> LLMResult:
    s = get_settings()
    base = s.openai_base_url.rstrip("/")
    payload: dict = {
        "model": s.openai_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        resp = await client.post(
            f"{base}/chat/completions",
            headers={
                "Authorization": f"Bearer {s.openai_api_key.strip()}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
    except httpx.HTTPError as exc:
        logger.warning("OpenAI-compatible request failed: %s", type(exc).__name__)
        raise LLMProviderError("Could not reach the configured AI provider.") from None

    if resp.status_code != 200:
        logger.warning("OpenAI-compatible API returned HTTP %s", resp.status_code)
        raise LLMProviderError(f"AI provider returned HTTP {resp.status_code}.")

    try:
        data = resp.json()
        content = data["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("empty content")
        return LLMResult(text=content.strip(), model_name=s.openai_model, provider="openai")
    except (ValueError, KeyError, IndexError, TypeError):
        raise LLMProviderError("AI provider returned an unexpected response.") from None


_GEMINI_FALLBACK_MODELS = (
    "gemini-3.5-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-flash-latest",
)


async def _call_gemini(
    client: httpx.AsyncClient,
    *,
    system_prompt: str,
    user_prompt: str,
    json_mode: bool,
    temperature: float,
) -> LLMResult:
    s = get_settings()
    configured = (s.gemini_model or "gemini-3.5-flash").strip().removeprefix("models/")
    candidates = [configured, *[m for m in _GEMINI_FALLBACK_MODELS if m != configured]]

    gen_config: dict = {"temperature": temperature}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": gen_config,
    }

    resp: httpx.Response | None = None
    used_model = configured
    for idx, model in enumerate(candidates):
        used_model = model
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent"
        )
        try:
            resp = await client.post(
                url,
                params={"key": s.gemini_api_key.strip()},
                headers={"Content-Type": "application/json"},
                json=payload,
            )
        except httpx.HTTPError as exc:
            logger.warning("Gemini request failed (%s) on model=%s", type(exc).__name__, model)
            if idx < len(candidates) - 1:
                continue
            raise LLMProviderError("Could not reach the Gemini API.") from None

        if resp.status_code in (404, 503) and idx < len(candidates) - 1:
            logger.warning(
                "Gemini model %s returned HTTP %s; trying fallback model.",
                model,
                resp.status_code,
            )
            continue
        break

    assert resp is not None
    if resp.status_code == 429:
        logger.warning("Gemini API returned HTTP 429 (model=%s)", used_model)
        raise LLMProviderError("Gemini API rate limit reached (HTTP 429). Please retry shortly.")
    if resp.status_code != 200:
        logger.warning("Gemini API returned HTTP %s (model=%s)", resp.status_code, used_model)
        raise LLMProviderError(f"Gemini API returned HTTP {resp.status_code}.")

    try:
        data = resp.json()
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(p.get("text", "") for p in parts).strip()
        if not text:
            raise ValueError("empty text")
        return LLMResult(text=text, model_name=used_model, provider="gemini")
    except (ValueError, KeyError, IndexError, TypeError):
        raise LLMProviderError("Gemini API returned an unexpected response.") from None


async def generate_text(
    *,
    system_prompt: str,
    user_prompt: str,
    json_mode: bool = False,
    temperature: float = 0.2,
    client: httpx.AsyncClient | None = None,
) -> LLMResult:
    """Call the configured LLM provider. Raises LLMNotConfiguredError if no key is set."""
    active = active_llm_provider()
    if active is None:
        raise LLMNotConfiguredError("No LLM API key is configured.")

    provider, _ = active

    async def _dispatch(http_client: httpx.AsyncClient) -> LLMResult:
        if provider == "openai":
            return await _call_openai(
                http_client,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                json_mode=json_mode,
                temperature=temperature,
            )
        return await _call_gemini(
            http_client,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            json_mode=json_mode,
            temperature=temperature,
        )

    if client is not None:
        return await _dispatch(client)

    async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as own_client:
        return await _dispatch(own_client)
