"""Similarity HTTP API — module3 engine wired in (thay stub, ADR-002 bước 2).

POST /check follows module3's §13 contract: the response carries is_suspect +
score + level + matched_source + matched_spans and NEVER is_violation —
violation is decided upstream (dispute/jury), not here.
"""
from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.similarity.detection.engine import get_engine

router = APIRouter()


class CheckRequest(BaseModel):
    text: str
    lang: str


def _engine():
    try:
        return get_engine()
    except Exception as exc:  # index missing / deps absent
        raise HTTPException(
            status_code=503, detail=f"similarity index not loaded: {exc}"
        ) from exc


@router.get("/status")
def status() -> dict:
    return _engine().status()


@router.post("/check")
async def check(req: CheckRequest) -> dict:
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="`text` must be non-empty source code")
    engine = _engine()
    supported = engine.status()["supported_langs"]
    lang = req.lang.lower()
    if lang not in supported:
        raise HTTPException(status_code=400, detail=f"`lang` must be one of {supported}")
    result = await run_in_threadpool(engine.check, req.text, lang)
    if "is_violation" in result:  # §13 hard boundary
        raise HTTPException(status_code=500, detail="contract breach: is_violation in result")
    return result
