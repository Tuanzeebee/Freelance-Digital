"""Logic serving pricing (§8 v2 + U2c/§6B v3): cold-start, confidence, nút bấm, guard.

- Tầng phục vụ hiện tại: bootstrap (train trên proxy Fiverr/Upwork) → confidence tối đa
  "medium" (§4.2, §11 cấm "high" ở bootstrap). "high" chỉ khi marketplace_mode có data thật.
- pricing_source:
    model      — XGBoost quantile (mặc định khi metadata.beats_baseline ≠ False)
    baseline   — median-category (evaluate.py Phase D đặt beats_baseline=False → tự chuyển)
    rule_based — anchor asset_type không có thống kê nhóm trong train → quantile toàn cục
- Cold-start: thiếu seller history + không có price prior → điền default từ metadata
  (KHÔNG magic number), hạ confidence="low", nới range ×COLDSTART_RANGE_WIDEN.
- OOD: description_length ngoài [P1, P99] của train → confidence="low".

U2c (v3 §3) — 4 nút bấm optional, luôn có prefill từ parser U2a; user không bấm gì vẫn
ra giá. Nút LỜI KHAI (scope/completeness) chỉ dịch P50 bên trong [P25,P75]; nút ĐIỀU
KHOẢN BÁN (license/bundle) nhân cả khoảng theo hệ số công khai trong config. User sửa
prefill → log correction (training data tương lai cho marketplace_mode).

§6B — mismatch guard: request có file_size_kb → so percentile lời khai vs bằng chứng;
text ≫ evidence → confidence low + nới range + CAP giá theo evidence + flag; evidence ≫
text → chỉ nới range (thiếu thông tin ≠ gian lận). Khi có cờ mismatch, KHÔNG nút nào
được tạo giá vượt cap (§6B.3).
"""

import json
import threading
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from app.pricing import config
from app.pricing.schemas import (
    DECLARED_BUTTONS,
    PriceRange,
    SuggestPriceRequest,
    SuggestPriceResponse,
    TopFactor,
)
from app.pricing.src.features.mismatch import (
    MismatchGuard,
    load_or_build_bootstrap_stats,
    text_complexity_score,
)
from app.pricing.src.features.text_features import (
    declared_completeness_proxy,
    declared_scope_proxy,
    scope_score,
)
from app.pricing.src.models.train import apply_conformal_tails, load_artifacts

# Bậc lệch khỏi trung tính của nút lời khai (−1 → về phía P25, +1 → về phía P75).
_SCOPE_OFFSET = {"S": -1.0, "M": 0.0, "L": 1.0}
_COMPLETENESS_OFFSET = {
    "SNIPPET_TEMPLATE": -1.0,
    "COMPONENT_MODULE": 0.0,
    "FULL_PRODUCT": 1.0,
}


class PricingService:
    def __init__(self) -> None:
        self.pipe, self.point, self.quantiles, self.meta = load_artifacts()
        self.cold = self.meta["cold_defaults"]
        # Serving predict trên 1 row: XGBoost mặc định chiếm HẾT core mỗi lần predict
        # → oversubscription khi nhiều request chạy song song trong threadpool.
        self.point.set_params(n_jobs=1)
        for m in self.quantiles.values():
            m.set_params(n_jobs=1)
        self._corrections_lock = threading.Lock()
        try:  # §6B: guard đọc stats precompute (fallback build); thiếu file → tắt, không chặn serve
            self.guard: MismatchGuard | None = MismatchGuard(load_or_build_bootstrap_stats())
        except (FileNotFoundError, KeyError) as e:
            print(f"[pricing] mismatch guard TẮT (thiếu stats): {e}")
            self.guard = None

    # ---------- helpers ----------

    def _desc_len(self, req: SuggestPriceRequest) -> float | None:
        if req.description_length is not None:
            return float(req.description_length)
        if req.description is not None:
            return float(len(req.description))
        return None

    def _predict_range_vnd(self, row: pd.DataFrame) -> list[float]:
        x = self.pipe.transform(row)
        # quantile models độc lập có thể giao nhau → ép p25≤p50≤p75 trên thang log
        logs = sorted(float(m.predict(x)[0]) for m in self.quantiles.values())
        tails = self.meta.get("conformal_tails")
        if tails:  # v3: nới/co 2 đuôi theo hệ số calibrate trên val (train.py)
            lo, hi = apply_conformal_tails(
                np.array([logs[0]]), np.array([logs[1]]), np.array([logs[2]]), tails
            )
            logs = sorted([float(lo[0]), logs[1], float(hi[0])])
        return [float(np.expm1(v)) for v in logs]

    def _resolve_buttons(self, req: SuggestPriceRequest) -> tuple[dict, dict]:
        """U2c: giá trị 4 nút = user chọn nếu có, không thì AI prefill từ text.

        User SỬA khác prefill → log correction (label rẻ mà quý cho marketplace_mode).
        """
        text = req.description or ""
        prefill = {
            "declared_scope": declared_scope_proxy(scope_score(text)),
            "declared_completeness": declared_completeness_proxy(text),
            "license_type": "PERSONAL",  # mặc định an toàn — không có tín hiệu từ text
            "bundle_level": "FILE_ONLY",
        }
        values, declared_by = {}, {}
        for btn in DECLARED_BUTTONS:
            user_val = getattr(req, btn)
            if user_val is not None:
                values[btn], declared_by[btn] = user_val, "user"
                if user_val != prefill[btn]:
                    self._log_correction(req.asset_type, btn, prefill[btn], user_val)
            else:
                values[btn], declared_by[btn] = prefill[btn], "ai_prefill"
        return values, declared_by

    def _log_correction(self, asset_type: str, button: str, prefill: str, user: str) -> None:
        record = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "asset_type": asset_type,
            "button": button,
            "ai_prefill": prefill,
            "user_choice": user,
        }
        # handler sync chạy trong threadpool của FastAPI → lock để các dòng jsonl
        # không cài răng lược khi nhiều request sửa nút cùng lúc
        with self._corrections_lock:
            config.CORRECTIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
            with config.CORRECTIONS_PATH.open("a", encoding="utf-8") as f:
                f.write(json.dumps(record, ensure_ascii=False) + "\n")

    # ---------- API chính ----------

    def suggest(self, req: SuggestPriceRequest) -> SuggestPriceResponse:
        anchor_src, anchor_cat = config.PROXY_ANCHORS[req.asset_type]
        anchor_key = f"{anchor_src}|{anchor_cat}"
        group_q = self.cold["group_price_quantiles_vnd"]

        desc_len = self._desc_len(req)
        cold_start = (
            req.seller_rating is None
            and req.seller_reviews_count is None
            and req.similar_assets_avg_price_vnd is None
        )
        p1, p99 = self.cold["description_length_p1_p99"]
        out_of_dist = desc_len is not None and not (p1 <= desc_len <= p99)

        beats_baseline = self.meta.get("beats_baseline")
        if anchor_key not in group_q:
            # anchor không có trong train → không tin model, dùng quantile toàn cục
            p25, p50, p75 = self.cold["global_price_quantiles_vnd"]
            source = "rule_based"
        elif beats_baseline is False:
            # phán quyết GATE E2 (v3): không model nào thắng ≥10% → serve baseline
            # median_subcategory; request có subcategory → quantiles phân khúc mịn,
            # không có / nhóm lạ → fallback nhóm category của anchor (như v2).
            p25, p50, p75 = group_q[anchor_key]
            sub_q = self.cold.get("subcategory_price_quantiles_vnd", {})
            if req.subcategory:
                sub_key = f"{anchor_key}|{req.subcategory}"
                if sub_key in sub_q:
                    p25, p50, p75 = sub_q[sub_key]
            source = "baseline"
        else:
            row = pd.DataFrame(
                [
                    {
                        "source": anchor_src,
                        "category": anchor_cat,
                        # text cho nhánh TF-IDF (SchemaPrepare tự bỏ nếu artifact không dùng)
                        "title": req.description or "",
                        "description_length": np.nan if desc_len is None else desc_len,
                        "seller_rating": (
                            np.nan if req.seller_rating is None else req.seller_rating
                        ),
                        "seller_reviews_count": (
                            np.nan
                            if req.seller_reviews_count is None
                            else float(req.seller_reviews_count)
                        ),
                    }
                ]
            )
            p25, p50, p75 = self._predict_range_vnd(row)
            source = "model"

        if source == "rule_based" or cold_start or out_of_dist:
            confidence = "low"
            p25, p75 = p25 / config.COLDSTART_RANGE_WIDEN, p75 * config.COLDSTART_RANGE_WIDEN
        else:
            confidence = "medium"  # trần của tầng bootstrap — label là proxy (§4.2)

        # ---------- U2c + §6B ----------
        values, declared_by = self._resolve_buttons(req)
        flags: list[str] = []

        # §6B: guard chỉ chạy khi có evidence (bootstrap không có artifact → bỏ qua,
        # giới hạn ghi README). Cap tính TRƯỚC mọi nút — không nút nào vượt cap.
        evidence_cap = None
        if req.file_size_kb is not None and self.guard is not None:
            text = req.description or ""
            result = self.guard.check(
                req.asset_type,
                text_complexity_score(text, req.asset_type),
                req.file_size_kb,
            )
            if result.mismatch:  # lời khai ≫ bằng chứng → phạt (§6B.2)
                flags.append("text_evidence_mismatch")
                confidence = "low"
                evidence_cap = self.guard.evidence_cap_vnd(result.evidence_pct, p25, p75)
                p25, p75 = (
                    p25 / config.COLDSTART_RANGE_WIDEN,
                    p75 * config.COLDSTART_RANGE_WIDEN,
                )
            elif result.sparse_description:  # bằng chứng ≫ lời khai → CHỈ nới range
                flags.append("sparse_description")
                p25, p75 = (
                    p25 / config.COLDSTART_RANGE_WIDEN,
                    p75 * config.COLDSTART_RANGE_WIDEN,
                )

        # Nút LỜI KHAI: dịch P50 bên trong [P25, P75] (§6B.3 — không phá khoảng giá)
        offset = (
            _SCOPE_OFFSET[values["declared_scope"]]
            + _COMPLETENESS_OFFSET[values["declared_completeness"]]
        ) / 2.0
        shift = offset * config.DECLARED_SHIFT_FRACTION
        p50 = p50 + shift * ((p75 - p50) if shift > 0 else (p50 - p25))

        # Nút ĐIỀU KHOẢN BÁN: đổi món hàng → nhân cả khoảng (hệ số công khai config)
        mult = (
            config.LICENSE_MULTIPLIERS[values["license_type"]]
            * config.BUNDLE_MULTIPLIERS[values["bundle_level"]]
        )
        p25, p50, p75 = p25 * mult, p50 * mult, p75 * mult

        # Có cờ mismatch: KHÔNG nút nào được tạo giá vượt cap evidence (§6B.3)
        if evidence_cap is not None:
            p50 = min(p50, evidence_cap)
            p75 = min(p75, max(evidence_cap, p25))
            p25 = min(p25, p50)

        top_factors = [
            TopFactor(
                feature=f["feature"],
                impact=f"gain={f['gain']} (ảnh hưởng toàn cục trong model bootstrap)",
            )
            for f in self.meta.get("global_top_factors", [])[:3]
        ]

        def vnd(x: float) -> int:  # làm tròn nghìn đồng, không âm
            return max(int(round(x, -3)), 1_000)

        return SuggestPriceResponse(
            suggested_price=vnd(p50),
            price_range=PriceRange(p25=vnd(p25), p50=vnd(p50), p75=vnd(p75)),
            confidence=confidence,
            mode=self.meta["mode"],
            pricing_source=source,
            top_factors=top_factors,
            declared_values=values,
            declared_by=declared_by,
            flags=flags,
        )


_service: PricingService | None = None
_init_lock = threading.Lock()


def get_service() -> PricingService:
    """Singleton — load artifact đúng 1 lần cho cả app (thay cho lifespan riêng,
    không đụng main.py của ai-service).

    Double-checked lock thay cho lru_cache: lru_cache KHÔNG giữ lock trong lúc gọi
    hàm → N request đầu tiên đồng thời load artifact N lần (RAM spike + chậm gấp N).
    Hot path sau khởi tạo = 1 phép đọc biến, không cầm lock.
    """
    global _service
    if _service is None:
        with _init_lock:
            if _service is None:
                _service = PricingService()
    return _service
