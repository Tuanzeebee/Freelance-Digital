"""Router pricing — mount tại /api/v1/pricing trong main.py của ai-service.

POST /suggest-price : gợi ý KHOẢNG giá (P25/P50/P75 VND) + confidence + pricing_source.
POST /job-budget    : ngân sách, ngày công, thời hạn gợi ý cho job client đăng (ADR-013).
GET  /health        : trạng thái model artifact.
GET  /test-ui       : trang test end-to-end detection → preset tự điền → suggest-price.
Giá trả về là GỢI Ý THAM KHẢO (proxy Fiverr/Upwork) — seller quyết định cuối (§2).
"""

import os
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.pricing.job_budget import get_estimator
from app.pricing.schemas import (
    JobBudgetRequest,
    JobBudgetResponse,
    SuggestPriceRequest,
    SuggestPriceResponse,
)

router = APIRouter()

_STATIC_DIR = Path(__file__).resolve().parent / "static"


def get_service():
    # pandas/sklearn/xgboost (~150MB resident, đo 2026-10-27) chỉ import khi cần.
    from app.pricing.service import get_service as _get

    return _get()


@router.on_event("startup")
def _warmup() -> None:
    """Load artifact lúc app khởi động thay vì lười ở request đầu tiên (~4,5s import
    + init) — production nhiều replica thì mỗi pod nóng máy trước khi nhận traffic.
    Thiếu artifact → app vẫn lên, /health báo degraded.
    PRICING_WARMUP=0 (compose dev) bỏ warmup: ~150MB RAM tới request đầu tiên."""
    if os.getenv("PRICING_WARMUP", "1") == "0":
        return
    try:
        get_service()
    except FileNotFoundError:
        print("[pricing] warmup: chưa có model artifact — serve degraded tới khi train")


@router.get("/test-ui", include_in_schema=False)
def test_ui() -> FileResponse:
    """Trang test thủ công (cùng origin → không cần CORS): upload code → detection
    (module 3) → bấm preset tự điền thông tin seller/asset → suggest-price."""
    return FileResponse(_STATIC_DIR / "test_pricing.html")


@router.get("/health")
def health() -> dict:
    try:
        svc = get_service()
    except FileNotFoundError:
        return {"status": "degraded", "model_loaded": False}
    return {
        "status": "ok",
        "model_loaded": True,
        "mode": svc.meta["mode"],
        "serving_model": svc.meta.get("serving_model", "median_category_baseline"),
        "trained_at": svc.meta["trained_at"],
    }


@router.post("/suggest-price", response_model=SuggestPriceResponse)
def suggest_price(req: SuggestPriceRequest) -> SuggestPriceResponse:
    try:
        svc = get_service()
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=503,
            detail="model artifact chưa được train — chạy python -m app.pricing.src.models.train",
        ) from exc
    return svc.suggest(req)


@router.post("/job-budget", response_model=JobBudgetResponse)
def job_budget(req: JobBudgetRequest) -> JobBudgetResponse:
    # Hai bảng commit cùng code (vn_day_rates.json, job_estimate_tables.json): không có nhánh "chưa train".
    return JobBudgetResponse(
        **get_estimator().suggest(req.category, req.level, req.title, req.skills, req.effort_days)
    )
