"""Pydantic schema biên API pricing (§2 + §8 v2; U2c + §6B v3) — sai range → 422."""

from typing import Literal

from pydantic import BaseModel, Field

AssetType = Literal["SOURCE_CODE", "DESIGN", "MUSIC", "MODEL_3D"]

# U2c (v3 §3): 4 nút bấm 1 chạm — TẤT CẢ optional, thiếu → AI prefill từ text.
# User không bấm gì vẫn phải ra giá được (v3 §6).
DeclaredScope = Literal["S", "M", "L"]
DeclaredCompleteness = Literal["SNIPPET_TEMPLATE", "COMPONENT_MODULE", "FULL_PRODUCT"]
LicenseType = Literal["PERSONAL", "COMMERCIAL", "EXCLUSIVE"]
BundleLevel = Literal["FILE_ONLY", "WITH_DOCS", "DOCS_SUPPORT"]

DECLARED_BUTTONS = ["declared_scope", "declared_completeness", "license_type", "bundle_level"]


class SuggestPriceRequest(BaseModel):
    asset_type: AssetType
    # U3 (v3): phân khúc mịn — có thì tầng baseline dùng quantiles subcategory,
    # không có thì fallback nhóm category của anchor (không bắt buộc).
    subcategory: str | None = Field(None, max_length=200)
    description: str | None = Field(None, max_length=20_000)
    description_length: int | None = Field(
        None, ge=0, le=100_000, description="ưu tiên hơn description nếu gửi cả hai"
    )
    seller_rating: float | None = Field(None, ge=0, le=5)
    seller_reviews_count: int | None = Field(None, ge=0)
    similar_assets_avg_price_vnd: float | None = Field(
        None, gt=0, description="giá TB asset tương tự trong catalog Prova (nếu có)"
    )
    # U2c — nút lời khai công việc (chỉ dịch điểm gợi ý trong [P25,P75], §6B.3)
    declared_scope: DeclaredScope | None = None
    declared_completeness: DeclaredCompleteness | None = None
    # U2c — nút điều khoản bán (đổi món hàng → nhân cả khoảng giá theo hệ số config)
    license_type: LicenseType | None = None
    bundle_level: BundleLevel | None = None
    # §6B — evidence từ artifact (marketplace; bootstrap có thì guard chạy, không có thì bỏ)
    file_size_kb: float | None = Field(None, gt=0)
    n_files: int | None = Field(None, ge=1)


class PriceRange(BaseModel):
    p25: int
    p50: int
    p75: int


class TopFactor(BaseModel):
    feature: str
    impact: str


class SuggestPriceResponse(BaseModel):
    suggested_price: int
    price_range: PriceRange
    currency: Literal["VND"] = "VND"
    confidence: Literal["high", "medium", "low"]
    mode: Literal["bootstrap", "marketplace"]
    pricing_source: Literal["model", "baseline", "rule_based"]
    top_factors: list[TopFactor]
    # U2c: giá trị 4 nút đã dùng + nút nào user chọn vs AI đoán (v3 §3 U2c)
    declared_values: dict[str, str] = {}
    declared_by: dict[str, Literal["user", "ai_prefill"]] = {}
    # §6B: text_evidence_mismatch | sparse_description
    flags: list[str] = []


# ADR-009: ngân sách gợi ý cho một job (client đăng), không phải giá asset.
JobCategory = Literal["design", "programming", "blockchain", "writing", "marketing", "music"]
JobLevel = Literal["beginner", "intermediate", "expert"]


class JobBudgetRequest(BaseModel):
    category: JobCategory
    level: JobLevel | None = None
    duration_days: int | None = Field(None, ge=1, le=365)


class JobBudgetResponse(BaseModel):
    p25: int
    p50: int
    p75: int
    currency: Literal["VND"] = "VND"
    # nhóm thật sự dùng: category_level_duration | category_level | category | global
    basis: str
    sample_size: int
    confidence: Literal["medium", "low"]
    source: Literal["upwork_job_posts"]
    exchange_rate: float
    notes: list[str] = []
