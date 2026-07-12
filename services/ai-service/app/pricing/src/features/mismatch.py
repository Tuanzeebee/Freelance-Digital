"""§6B (v3) — Chống bịa feature: TEXT = LỜI KHAI, ARTIFACT = BẰNG CHỨNG.

Seller viết mô tả phóng đại ("enterprise system, kubernetes, full platform") cho một
asset nhỏ để đẩy giá gợi ý lên. Guard: chuẩn hoá complexity_text và complexity_evidence
về PERCENTILE trong cùng asset_type rồi so lệch:

- text ≫ evidence (|Δ| > MISMATCH_DELTA_PCT): mô tả phóng đại → confidence low,
  nới range, GIÁ BÁM NHÁNH EVIDENCE (cap), flag `text_evidence_mismatch`.
- evidence ≫ text: file lớn nhưng mô tả sơ sài — thiếu thông tin ≠ gian lận →
  CHỈ nới range + flag `sparse_description`, KHÔNG kéo giá sập.

GIỚI HẠN TRUNG THỰC (§6B cuối): bootstrap_mode không có artifact thật — thống kê
evidence lấy từ synthetic.parquet (đánh dấu placeholder). Guard đầy đủ chỉ có ý nghĩa
ở marketplace_mode khi có file upload thật. Ghi rõ trong README, không over-claim.
"""

import json
from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.pricing import config
from app.pricing.src.features.text_features import scope_score, tech_term_count


def text_complexity_score(text: str, asset_type: str) -> float:
    """Điểm phức tạp LỜI KHAI: scope words + từ khoá kỹ thuật của asset_type.

    Deterministic (parser U2a) — seller kiểm soát được nên CHỈ dùng để so với evidence,
    không bao giờ một mình quyết giá.
    """
    return scope_score(text) + tech_term_count(text, asset_type)


@dataclass
class MismatchResult:
    text_pct: float
    evidence_pct: float
    delta: float  # text_pct − evidence_pct (dương = khai to hơn bằng chứng)
    mismatch: bool  # text ≫ evidence → phạt
    sparse_description: bool  # evidence ≫ text → chỉ nới range


class MismatchGuard:
    """So lệch percentile lời khai vs bằng chứng trong cùng asset_type.

    stats = {
      "text":     {asset_type: list điểm complexity_text của phân khúc train},
      "evidence": {asset_type: list file_size_kb tham chiếu},
      "placeholder_evidence": bool,   # True nếu evidence lấy từ synthetic (bootstrap)
    }
    """

    def __init__(self, stats: dict) -> None:
        self.stats = {
            "text": {k: np.sort(np.asarray(v, float)) for k, v in stats["text"].items()},
            "evidence": {
                k: np.sort(np.asarray(v, float)) for k, v in stats["evidence"].items()
            },
        }
        self.placeholder_evidence = bool(stats.get("placeholder_evidence", False))

    @staticmethod
    def _percentile(sorted_vals: np.ndarray, x: float) -> float:
        """Percentile (0..100) của x trong phân phối tham chiếu (midpoint cho ties)."""
        lo = np.searchsorted(sorted_vals, x, side="left")
        hi = np.searchsorted(sorted_vals, x, side="right")
        return float(100.0 * (lo + hi) / (2 * len(sorted_vals)))

    def check(
        self, asset_type: str, text_score: float, file_size_kb: float
    ) -> MismatchResult:
        text_pct = self._percentile(self.stats["text"][asset_type], text_score)
        evidence_pct = self._percentile(self.stats["evidence"][asset_type], file_size_kb)
        delta = text_pct - evidence_pct
        return MismatchResult(
            text_pct=text_pct,
            evidence_pct=evidence_pct,
            delta=delta,
            mismatch=delta > config.MISMATCH_DELTA_PCT,
            sparse_description=-delta > config.MISMATCH_DELTA_PCT,
        )

    @staticmethod
    def evidence_cap_vnd(evidence_pct: float, p25: float, p75: float) -> float:
        """Cap giá "bám nhánh evidence" cho bootstrap: nội suy percentile evidence
        trong [P25, P75] đã calibrate của nhóm.

        marketplace_mode sẽ thay bằng P75 của comps tính theo evidence thật (§6B.2c) —
        bootstrap không có comps-evidence nên đây là bản gần đúng công khai.
        """
        return p25 + (evidence_pct / 100.0) * (p75 - p25)


def load_or_build_bootstrap_stats() -> dict:
    """Serving: ưu tiên stats đã precompute lúc train (models/mismatch_stats.json —
    tránh đọc parquet 19MB + regex 14K title ở MỖI process start, đo được ~1,2s);
    thiếu file (artifact cũ) → build lại từ parquet như trước."""
    path = config.MODELS_DIR / "mismatch_stats.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return build_bootstrap_stats()


def save_bootstrap_stats() -> dict:
    """Gọi từ train.py: precompute stats → models/mismatch_stats.json."""
    stats = build_bootstrap_stats()
    config.MODELS_DIR.mkdir(parents=True, exist_ok=True)
    (config.MODELS_DIR / "mismatch_stats.json").write_text(
        json.dumps(stats, ensure_ascii=False), encoding="utf-8"
    )
    return stats


def build_bootstrap_stats() -> dict:
    """Stats bootstrap: text từ TITLE TRAIN THẬT của anchor mỗi asset_type
    (config.PROXY_ANCHORS); evidence từ synthetic.parquet (PLACEHOLDER — bootstrap
    không có artifact thật, xem giới hạn ở docstring module)."""
    train = pd.read_parquet(
        config.SPLITS_DIR / "train.parquet", columns=["source", "category", "title"]
    )
    synthetic = pd.read_parquet(
        config.INTERIM_DIR / "synthetic.parquet", columns=["asset_type", "file_size_kb"]
    )
    text_stats, evidence_stats = {}, {}
    for asset_type, (src, cat) in config.PROXY_ANCHORS.items():
        titles = train.loc[
            (train["source"] == src) & (train["category"] == cat), "title"
        ].fillna("")
        text_stats[asset_type] = [
            text_complexity_score(t, asset_type) for t in titles
        ]
        evidence_stats[asset_type] = (
            synthetic.loc[synthetic["asset_type"] == asset_type, "file_size_kb"]
            .astype(float)
            .tolist()
        )
    return {
        "text": text_stats,
        "evidence": evidence_stats,
        "placeholder_evidence": True,
    }
