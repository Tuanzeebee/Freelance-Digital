"""One OpenAI call per paid generation. Never logs the user's text or the output."""
from __future__ import annotations

import os
import time

import openai

from app.assist.prompts import system_prompt
from app.assist.schema import JSON_ACTIONS, InvalidOutput, parse_output, response_format

BACKOFF = (1, 2, 4)  # seconds before retry 1, 2, 3
MAX_COMPLETION_TOKENS = 4000  # ~1,200 words plus reasoning headroom


class GenerateError(Exception):
    """A generation that failed for good; code is the error_code billing records."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _code(exc: Exception) -> tuple[str, bool]:
    """(error_code, transient) for an OpenAI SDK error."""
    if isinstance(exc, openai.RateLimitError):
        return "rate_limited", True
    if isinstance(exc, openai.APITimeoutError):
        return "timeout", True
    if isinstance(exc, (openai.APIConnectionError, openai.InternalServerError)):
        return "provider_error", True
    return "provider_error", False


def make_client():
    """OpenAI client over HTTPS with certificate checks (SDK defaults). The SDK's own retries are
    off: generate() retries with its own backoff. OPENAI_TIMEOUT (default 40 s) keeps four attempts
    inside billing's 3-minute refund window."""
    return openai.OpenAI(
        api_key=os.environ["OPENAI_API_KEY"],
        timeout=float(os.getenv("OPENAI_TIMEOUT", "40")),
        max_retries=0,
    )


def generate(action: str, text: str, lang: str, client, model: str, sleep=time.sleep) -> str:
    """Rewrite text with the prompt of action. Retries rate limits, timeouts and server errors 3
    times (1/2/4 s); raises GenerateError with the final error code."""
    messages = [
        {"role": "system", "content": system_prompt(action, lang)},
        {"role": "user", "content": text},
    ]
    extra = {"response_format": response_format(action)} if action in JSON_ACTIONS else {}
    for attempt in range(len(BACKOFF) + 1):
        try:
            resp = client.chat.completions.create(
                model=model, messages=messages, max_completion_tokens=MAX_COMPLETION_TOKENS, **extra
            )
        except Exception as exc:  # noqa: BLE001 — every failure maps onto an error_code
            code, transient = _code(exc)
            if not transient or attempt == len(BACKOFF):
                raise GenerateError(code) from None  # from None: the SDK error may quote the request
            sleep(BACKOFF[attempt])
            continue
        out = (resp.choices[0].message.content or "").strip() if resp.choices else ""
        if not out:
            raise GenerateError("empty_output")
        if action in JSON_ACTIONS:
            try:
                return parse_output(action, out)
            except InvalidOutput:
                raise GenerateError("invalid_output") from None  # not transient: billing refunds
        return out
    raise GenerateError("provider_error")  # unreachable
