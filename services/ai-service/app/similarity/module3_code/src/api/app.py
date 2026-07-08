"""Module 3 API — POST /check, GET /health (spec Phase C, §13).

Integration contract (§13, FDASmart monorepo):
  - /check returns ONLY: is_suspect + score + matched_source + matched_spans
    + tier (plus request metadata). It NEVER returns `is_violation` —
    violation is decided upstream (on-chain hash+timestamp evidence in
    AssetRegistry.sol + dispute/jury flow), not by this module.
  - Response envelope follows the platform standard:
    { success, data, error, meta: { timestamp, request_id } }.
  - Standalone service; ai-service mounts it as a router or calls it
    internally at a later integration step. No blockchain logic here.
  - Rate limiting is enforced at the api-gateway, not in this module.

Accepts JSON {"text": ..., "lang": ...} or multipart form (file=..., lang=...).
"""
from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse

from src import config
from src.api.jobs import JobManager
from src.frontend.registry import lang_for_path
from src.pipeline.query import QueryEngine
from src.pipeline.zip_scan import scan_zip

SUPPORTED_LANGS = sorted(set(config.EXT_LANG.values()))
MAX_TEXT_BYTES = config.MAX_TEXT_BYTES

engine: QueryEngine | None = None
jobs = JobManager(workers=config.ZIP_JOB_WORKERS, ttl_s=config.ZIP_JOB_TTL_S)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global engine
    try:
        engine = QueryEngine()
    except FileNotFoundError:
        engine = None  # /check returns 503 until the index is built
    yield


app = FastAPI(title="Module 3 — Source Code Similarity", version="1.0.0", lifespan=lifespan)


def envelope(data: dict | None, error: str | None = None) -> dict:
    return {
        "success": error is None,
        "data": data,
        "error": error,
        "meta": {
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "request_id": str(uuid.uuid4()),
        },
    }


def fail(status: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content=envelope(None, message))


@app.get("/", include_in_schema=False)
async def test_page():
    """Dev/test upload page (same origin as /check, so no CORS needed)."""
    page = config.ROOT / "static" / "test_upload.html"
    if page.is_file():
        return FileResponse(page, media_type="text/html")
    return fail(404, "static/test_upload.html not found")


@app.get("/health")
async def health() -> dict:
    return envelope(
        {
            "status": "ok",
            "index_loaded": engine is not None,
            "indexed_docs": len(engine.index) if engine else 0,
            "supported_langs": SUPPORTED_LANGS,
        }
    )


@app.post("/check")
async def check(request: Request):
    if engine is None:
        return fail(503, "similarity index not loaded — run src.pipeline.index_build")

    content_type = request.headers.get("content-type", "")
    text: str | None = None
    lang: str | None = None

    if content_type.startswith("multipart/form-data"):
        form = await request.form()
        upload = form.get("file")
        lang_field = form.get("lang")
        lang = lang_field if isinstance(lang_field, str) and lang_field else None
        if upload is None or isinstance(upload, str):
            return fail(400, "multipart request must include a `file` part")
        raw = await upload.read()
        if len(raw) > MAX_TEXT_BYTES:
            return fail(400, f"file too large (> {MAX_TEXT_BYTES} bytes)")
        text = raw.decode("utf-8", errors="replace")
        if lang is None and upload.filename:
            lang = lang_for_path(upload.filename)
    else:
        try:
            body = await request.json()
        except Exception:
            return fail(400, "body must be JSON {text, lang} or multipart form-data")
        if not isinstance(body, dict):
            return fail(400, "body must be a JSON object with `text` and `lang`")
        text = body.get("text")
        lang = body.get("lang")

    if not text or not isinstance(text, str) or not text.strip():
        return fail(400, "`text` (or uploaded file) must be non-empty source code")
    if len(text.encode("utf-8", errors="replace")) > MAX_TEXT_BYTES:
        return fail(400, f"text too large (> {MAX_TEXT_BYTES} bytes)")
    if not lang or not isinstance(lang, str):
        return fail(400, f"`lang` is required (one of {SUPPORTED_LANGS}, or a filename with a known extension)")
    lang = lang.lower()

    # CPU-bound work runs in the threadpool so the event loop stays responsive
    result = await run_in_threadpool(engine.check, text, lang)
    # §13 hard boundary: this payload must never contain `is_violation`
    # (explicit check, not `assert` — asserts vanish under `python -O`)
    if "is_violation" in result:
        return fail(500, "contract breach: is_violation must never leave this module")
    return envelope(result)


# ---------------------------------------------------------------------------
# ZIP upload: one archive per request, scanned as an async job (202 + poll)
# ---------------------------------------------------------------------------
def _zip_job(data: bytes):
    """Build the job body: scan the archive, check every source file."""

    def run(progress) -> dict:
        import time as _time

        t0 = _time.perf_counter()
        files, skipped = scan_zip(data)  # ValueError -> job "failed" with reason
        progress(0, len(files))
        results = []
        n_suspect = 0
        partial = False
        for i, sf in enumerate(files):
            if (_time.perf_counter() - t0) * 1000 > config.ZIP_TOTAL_BUDGET_MS:
                partial = True
                skipped["job_budget_exhausted"] = len(files) - i
                break
            r = engine.check(sf.text, sf.lang)
            item = {
                "path": sf.path,
                "lang": sf.lang,
                "size": sf.size,
                "score": r["score"],
                "level": r["level"],
                "is_suspect": r["is_suspect"],
                "tier": r["tier"],
                "matched_source": r["matched_source"],
            }
            if r["is_suspect"]:
                n_suspect += 1
                item["matched_spans"] = r["matched_spans"][:20]
            results.append(item)
            progress(i + 1, len(files))
        results.sort(key=lambda x: (-x["is_suspect"], -x["score"], x["path"]))
        return {
            "summary": {
                "files_scanned": len(results),
                "files_skipped": sum(skipped.values()),
                "suspects": n_suspect,
                "max_score": max((x["score"] for x in results), default=0.0),
                "partial": partial,
                "elapsed_ms": round((_time.perf_counter() - t0) * 1000),
            },
            "skipped": skipped,
            "files": results,
        }

    return run


@app.post("/check/zip")
async def check_zip(request: Request):
    """Accept exactly ONE .zip archive; returns 202 + job_id for polling."""
    if engine is None:
        return fail(503, "similarity index not loaded — run src.pipeline.index_build")
    if not request.headers.get("content-type", "").startswith("multipart/form-data"):
        return fail(400, "send multipart/form-data with a single `file` part (.zip)")
    form = await request.form()
    uploads = [v for v in form.getlist("file") if not isinstance(v, str)]
    if len(uploads) != 1:
        return fail(400, "exactly one `file` part (.zip) is required")
    upload = uploads[0]
    data = await upload.read()
    if len(data) > config.ZIP_MAX_BYTES:
        return fail(400, f"archive exceeds {config.ZIP_MAX_BYTES // (1024 * 1024)}MB cap")
    if not data.startswith(b"PK"):
        return fail(400, "file is not a ZIP archive")
    try:
        job = jobs.submit(_zip_job(data))
    except RuntimeError as exc:
        return fail(429, str(exc))
    return JSONResponse(
        status_code=202,
        content=envelope({"job_id": job.id, "status": job.status, "poll": f"/check/zip/{job.id}"}),
    )


@app.get("/check/zip/{job_id}")
async def check_zip_status(job_id: str):
    job = jobs.get(job_id)
    if job is None:
        return fail(404, "unknown or expired job_id")
    payload = job.to_public()
    if "is_violation" in str(payload):  # §13 guard applies to batch results too
        return fail(500, "contract breach: is_violation must never leave this module")
    return envelope(payload)
