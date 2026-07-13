"""U2a — Parser deterministic suy độ phức tạp/quy mô từ text (v3 §3).

Tái lập 100%: chỉ regex + list từ khoá tĩnh, KHÔNG LLM/embedding trong đường benchmark.
User không phải nhập gì thêm — mọi tín hiệu suy từ title/description vốn có khi đăng.
Mỗi hàm có docstring nêu định nghĩa; kiểm bằng tests/test_text_features.py.

Cũng chứa mapping proxy cho 4 nút U2c ở bootstrap_mode (data proxy không có cột
declared_* thật): scope_score → declared_scope, từ khoá hoàn thiện → declared_completeness.
Đây là proxy-of-proxy, độ tin cậy thấp — chỉ dùng để CHẤM ĐIỂM ở Feature Utility Audit
và làm prefill, ghi rõ giới hạn ở notebook 04b (v3.1 §B4).
"""

import re

import pandas as pd

from app.pricing.src.features.build_features import TECH_KEYWORDS

FEATURE_NAMES = [
    "n_deliverables",
    "tech_term_count",
    "scope_score",
    "title_len_tokens",
    "desc_len_tokens",
    "has_numbers",
    "n_bullet_points",
]

# Danh từ sản phẩm đi kèm số lượng ("5 pages", "3 concepts") — đơn + số nhiều.
_DELIVERABLE_NOUNS = (
    "page|screen|concept|revision|design|logo|banner|post|article|word|"
    "video|track|song|stem|model|render|illustration|icon|slide|email|"
    "product|item|image|photo|variation|version|deliverable|mockup|wireframe"
)
# Cho phép 1 tính từ chen giữa số và danh từ ("2 landing pages", "3 custom logos").
_DELIVERABLE_RE = re.compile(
    rf"\b(\d+)\s+(?:[a-z]+\s+)?(?:{_DELIVERABLE_NOUNS})s?\b", re.IGNORECASE
)

# Từ quy mô lớn (+1) và quy mô nhỏ (−1) — v3 §3 U2a.
_SCOPE_LARGE = [
    "enterprise", "full", "complete", "end-to-end", "end to end", "platform",
    "system", "advanced", "professional", "premium", "unlimited", "custom",
]
_SCOPE_SMALL = [
    "simple", "basic", "single", "small", "minor", "quick", "mini", "starter",
    "one page", "landing page", "template",
]

_BULLET_RE = re.compile(r"^\s*[-*•·▪✓✔–]\s+", re.MULTILINE)
_NUMBER_RE = re.compile(r"\d")
_WORD_RE = re.compile(r"\S+")


def _count_phrases(text_lower: str, phrases: list[str]) -> int:
    """Đếm số lần xuất hiện của các cụm từ (word-boundary, không đè lên nhau)."""
    return sum(
        len(re.findall(rf"(?<!\w){re.escape(p)}(?!\w)", text_lower)) for p in phrases
    )


def n_deliverables(text: str) -> float:
    """Tổng SỐ LƯỢNG deliverable khai trong text: "5 pages, 3 concepts" → 8.

    Chỉ số đi liền danh từ sản phẩm mới tính (bỏ "24 hours", "100% satisfaction").
    """
    return float(sum(int(m) for m in _DELIVERABLE_RE.findall(str(text))))


def tech_term_count(text: str, asset_type: str | None = None) -> float:
    """Số từ khoá kỹ thuật (list tĩnh TECH_KEYWORDS của v2 §4.3) xuất hiện trong text.

    asset_type=None (bootstrap không biết loại) → đếm trên hợp của cả 4 list.
    """
    text_lower = str(text).lower()
    if asset_type is not None:
        kws = TECH_KEYWORDS.get(asset_type, [])
    else:
        kws = sorted({kw for lst in TECH_KEYWORDS.values() for kw in lst})
    return float(_count_phrases(text_lower, kws))


def scope_score(text: str) -> float:
    """Điểm quy mô = (#từ quy mô lớn) − (#từ quy mô nhỏ). Dương → mô tả dự án lớn."""
    text_lower = str(text).lower()
    return float(
        _count_phrases(text_lower, _SCOPE_LARGE) - _count_phrases(text_lower, _SCOPE_SMALL)
    )


def n_tokens(text: str) -> float:
    """Số token tách theo whitespace."""
    return float(len(_WORD_RE.findall(str(text))))


def has_numbers(text: str) -> float:
    """1.0 nếu text chứa chữ số, ngược lại 0.0."""
    return 1.0 if _NUMBER_RE.search(str(text)) else 0.0


def n_bullet_points(text: str) -> float:
    """Số dòng bắt đầu bằng ký tự bullet (-, *, •, ✓...) — proxy mức cấu trúc mô tả."""
    return float(len(_BULLET_RE.findall(str(text))))


def extract_features(df: pd.DataFrame, asset_type: str | None = None) -> pd.DataFrame:
    """Sinh đủ 7 feature U2a từ DataFrame có cột `title` (tuỳ chọn `description`).

    Feature scope/tech/deliverable/numbers/bullets tính trên title+description gộp;
    nguồn không có description (Fiverr) → chỉ title (giới hạn ghi ở notebook 04b).
    """
    title = df["title"].fillna("").astype(str)
    desc = (
        df["description"].fillna("").astype(str)
        if "description" in df.columns
        else pd.Series("", index=df.index)
    )
    full = (title + " " + desc).str.strip()
    return pd.DataFrame(
        {
            "n_deliverables": full.map(n_deliverables),
            "tech_term_count": full.map(lambda t: tech_term_count(t, asset_type)),
            "scope_score": full.map(scope_score),
            "title_len_tokens": title.map(n_tokens),
            "desc_len_tokens": desc.map(n_tokens),
            "has_numbers": full.map(has_numbers),
            "n_bullet_points": full.map(n_bullet_points),
        },
        index=df.index,
    )


# ---------- U2c: mapping proxy cho nút bấm ở bootstrap_mode (v3 §3 U2c) ----------

_COMPLETE_FULL = ["full", "complete", "end-to-end", "end to end", "turnkey", "ready to use"]
_COMPLETE_SNIPPET = ["snippet", "template", "sample", "component", "module", "plugin", "widget"]


def declared_scope_proxy(score: float) -> str:
    """Map scope_score → nút Quy mô S/M/L (prefill + chấm điểm FUA ở bootstrap)."""
    if score <= -1:
        return "S"
    if score >= 2:
        return "L"
    return "M"


def declared_completeness_proxy(text: str) -> str:
    """Map từ khoá → nút Mức hoàn thiện (proxy-of-proxy, độ tin cậy thấp).

    "full/complete/turnkey" → FULL_PRODUCT; "snippet/template/component" →
    SNIPPET_TEMPLATE; còn lại COMPONENT_MODULE (giữa).
    """
    text_lower = str(text).lower()
    if _count_phrases(text_lower, _COMPLETE_FULL) > 0:
        return "FULL_PRODUCT"
    if _count_phrases(text_lower, _COMPLETE_SNIPPET) > 0:
        return "SNIPPET_TEMPLATE"
    return "COMPONENT_MODULE"


def map_declared_proxies(df: pd.DataFrame) -> pd.DataFrame:
    """declared_scope + declared_completeness bản proxy từ parser (bootstrap_mode).

    license_type/bundle_level KHÔNG suy được từ title proxy → không chấm ở bootstrap
    (v3.1 §B4: ghi rõ, không over-claim).
    """
    feats = extract_features(df)
    title = df["title"].fillna("").astype(str)
    desc = (
        df["description"].fillna("").astype(str)
        if "description" in df.columns
        else pd.Series("", index=df.index)
    )
    full = (title + " " + desc).str.strip()
    return pd.DataFrame(
        {
            "declared_scope": feats["scope_score"].map(declared_scope_proxy),
            "declared_completeness": full.map(declared_completeness_proxy),
        },
        index=df.index,
    )


_SCOPE_ORDER = {"S": 0.0, "M": 1.0, "L": 2.0}
_COMPLETENESS_ORDER = {"SNIPPET_TEMPLATE": 0.0, "COMPONENT_MODULE": 1.0, "FULL_PRODUCT": 2.0}


def declared_to_ordinal(declared: pd.DataFrame) -> pd.DataFrame:
    """Chuyển 2 nút proxy sang thang thứ tự để chấm spearman/MI ở FUA."""
    return pd.DataFrame(
        {
            "declared_scope": declared["declared_scope"].map(_SCOPE_ORDER),
            "declared_completeness": declared["declared_completeness"].map(
                _COMPLETENESS_ORDER
            ),
        },
        index=declared.index,
    )
