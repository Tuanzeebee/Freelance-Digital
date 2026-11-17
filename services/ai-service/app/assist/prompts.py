"""System prompts of the paid AI actions (ADR-048). Keys match billing.ai_actions codes."""
from __future__ import annotations

_RULES = (
    "Keep the meaning and every fact the user gave. Do not invent features, numbers, prices, deadlines, "
    "clients, technologies or guarantees that are not in the text. If something important is missing, "
    "leave it out rather than guessing. Reply with the rewritten text only: no preamble, no notes, no "
    "Markdown headings. At most 1,200 words."
)

PROMPTS: dict[str, str] = {
    "job_brief_optimize": (
        "You rewrite a client's job brief for a freelance marketplace so freelancers understand it at once: "
        "the goal, the deliverables, the requirements and what the client will provide, in short clear "
        "paragraphs or a plain list. " + _RULES
    ),
    "asset_description_optimize": (
        "You rewrite the description of a digital asset (code, design, template, document) sold on a "
        "marketplace so buyers understand what it is, what it contains and how to use it, in short clear "
        "paragraphs or a plain list. " + _RULES
    ),
}

LANGS = {
    "vi": "Write in Vietnamese.",
    "en": "Write in English.",
    "": "Write in the same language as the user's text.",
}


def system_prompt(action: str, lang: str) -> str:
    return PROMPTS[action] + " " + LANGS.get(lang, LANGS[""])
