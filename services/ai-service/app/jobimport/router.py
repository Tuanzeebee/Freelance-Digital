"""POST /api/v1/ai/job-import/extract: free text extraction before a paid job_import (ADR-059).

The gateway requires a token and limits 10/min per account. The file is read in memory and
dropped; neither its name nor its text is logged.
"""
from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import JSONResponse

from app.jobimport.extract import MAX_FILE_BYTES, ExtractError, extract_text

router = APIRouter()

MESSAGES = {
    "FILE_TOO_LARGE": "File must be at most 4 MB",
    "UNSUPPORTED_FORMAT": "Supported: .docx, .xlsx, .txt, .csv (save .xls/.doc as .xlsx/.docx)",
    "EMPTY_DOCUMENT": "No text found in the document",
    "VALIDATION_ERROR": "Send the document as the multipart field 'file'",
}


def _envelope(status: int, data=None, code: str | None = None) -> JSONResponse:
    return JSONResponse(status_code=status, content={
        "success": code is None,
        "data": data,
        "error": None if code is None else {"code": code, "message": MESSAGES[code]},
        "meta": {"timestamp": datetime.now(UTC).isoformat(), "request_id": str(uuid.uuid4())},
    })


@router.post("/extract")
async def extract(file: Annotated[UploadFile | None, File()] = None) -> JSONResponse:
    if file is None:
        return _envelope(400, code="VALIDATION_ERROR")
    data = await file.read(MAX_FILE_BYTES + 1)
    try:
        out = extract_text(data)
    except ExtractError as e:
        return _envelope(e.status, code=e.code)
    return _envelope(200, {"text": out.text, "chars": out.chars, "truncated": out.truncated, "format": out.format})
