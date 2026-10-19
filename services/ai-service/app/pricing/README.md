# Module 2 — AI Pricing

Gợi ý **khoảng giá** (P25/P50/P75, VND) cho digital asset trên Prova.
Spec: [02_AI_PRICING_v2.md](02_AI_PRICING_v2.md) → [03_AI_PRICING_v3_UPGRADE.md](03_AI_PRICING_v3_UPGRADE.md)
→ [04_AI_PRICING_v3.1_FEATURE_AUDIT.md](04_AI_PRICING_v3.1_FEATURE_AUDIT.md).
Trạng thái: **v3 hoàn tất — ✅ GATE E2 đã duyệt (2026-07-12): serve
`median_subcategory_baseline` + khoảng giá nhóm; U2c nút bấm + §6B mismatch guard
chạy ở tầng service; XGBoost giữ làm khung `marketplace_mode`.**

## Kết quả v3 (benchmark chính = fiverr_offers, metric quyết định = MedAE + within-subcategory lift ≥10%)

Chuỗi bằng chứng 3 gate (số trong `reports/`):

- **E0 — signal audit** (notebook 04): category chỉ giải thích 5,9% phương sai log-giá,
  +subcategory → 26,5%; oracle probe TF-IDF(title) k-NN thắng median-category +12,5%
  nhưng **thua median-subcategory −16,7%**; 74,6% giá nằm ở 10 mốc (lượng tử hoá).
- **E0.5 — feature utility audit** (notebook 04b, chấm trên residual đã khử subcategory):
  **chỉ `subcategory` KEEP (+5,3% drop-column)**; 21/22 feature DROP — toàn bộ U1 comps,
  U2a parser, U2b effort chỉ là "subcategory viết cách khác + noise" trên title ~48 ký tự;
  `similar_assets_avg_price` (v2) **gây hại −18,5%** dù SHAP cao nhất.
- **E2 — benchmark test** (notebook 05): XGBoost v3 (subcategory-only) MedAE +8,94%
  so baseline (< ngưỡng 10%) nhưng lift within-subcategory **−9,5%** và Spearman thua;
  kNN-comps hoà MedAE, lift −33%. Ablation nhóm: thêm U1/U2 đều làm tệ hơn.
  **→ Không model nào thắng ≥10% → serve `median_subcategory_baseline`** (luật §A1
  chốt trước khi nhìn số — kết luận khoa học hợp lệ, không phải thất bại phải giấu).

Coverage [P25,P75] sau conformal calibration (v3, sửa lỗi 38% của Phase D): XGBoost
50,3%, kNN 51,5% (đạt gate [45,55]%); khoảng empirical của baseline over-cover ~60%
do giá lượng tử hoá — lệch hướng an toàn, khai báo thay vì ép số.

## ⚠️ GIỚI HẠN & GIẢ ĐỊNH (đọc trước khi dùng số)

1. **Label là proxy.** Toàn bộ giá train lấy từ dịch vụ/gig freelance (Fiverr/Upwork/contracts,
   USD) — KHÔNG phải giá digital asset Web3 bán một lần. Tầng **bootstrap** confidence tối đa
   `medium`; giá trả về là **gợi ý tham khảo cho seller lúc đăng**, seller quyết định cuối.
   CẤM UI dùng làm "AI certified price" cho buyer (§6B.4).
2. **Text proxy chỉ là title ngắn.** Fiverr không có description → kết luận "text không
   vượt phân khúc" chỉ đúng cho data proxy này. Hạ tầng U1 comps/U2 effort/parser đã có
   sẵn (`src/features/`, `src/models/effort_model.py`) — tham chiến lại ở
   `marketplace_mode` khi có mô tả + artifact + giá chốt thật của Prova.
3. **Mismatch guard §6B ở bootstrap là bản giới hạn:** thống kê evidence lấy từ synthetic
   (placeholder) vì chưa có artifact thật; guard đầy đủ chỉ có ý nghĩa ở marketplace_mode.
   Hệ số license/bundle là quy tắc công khai trong `config.py` (chưa có data học).
4. **Tỷ giá cố định** 1 USD = 26.000 VND (2026-07-11) — trong `config.py`, không tự cập nhật.
5. **Chỉ record fixed-price** vào label; hourly bị loại (xem `reports/ingest_log.json`).
   Nhãn effort thật (`duration`/`hours`) CHỈ là target của effort model, cấm làm feature
   giá (v3.1 §C — corr(hours, total_paid)=0,61 ≈ giá viết cách khác).
6. Chiến lược launch 3 tầng (§4.2): `rule_based` (catalog trống) → `bootstrap` (proxy)
   → `marketplace` (retrain khi Prova có ≥ 300 giao dịch thật/asset_type; CHỈ học từ
   giá chốt thành công, cấm học listing price — §6B.5).

## Chạy end-to-end

```bash
cd services/ai-service
python -m app.pricing.src.data.download --check   # kiểm tra 5 nguồn raw trong app/pricing/data/
python -m app.pricing.src.data.ingest             # → labels + effort_labels + splits/ + ingest_log
python -m app.pricing.src.models.train            # → models/ artifact + metadata (conformal, quantiles)
python -m app.pricing.src.models.evaluate         # → reports/metrics.json (benchmark v2, Phase D)
python -m app.pricing.src.models.evaluate_v3      # → reports/metrics_v3.json (benchmark v3, GATE E2)
python -m app.pricing.src.data.make_synthetic     # → 2.000 record demo (KHÔNG vào metric)
python -m pytest app/pricing/tests/ -q            # 78 test
jupyter nbconvert --to notebook --execute --inplace app/pricing/notebooks/*.ipynb
python -m uvicorn main:app                        # POST /api/v1/pricing/suggest-price
```

API request (mọi field ngoài `asset_type` đều optional — không bấm gì vẫn ra giá):
4 nút U2c `declared_scope`/`declared_completeness`/`license_type`/`bundle_level`
(thiếu → AI prefill từ description, response ghi `declared_by`), `subcategory`,
evidence `file_size_kb`/`n_files`. Response: `{suggested_price, price_range, currency,
confidence, mode, pricing_source, top_factors, declared_values, declared_by, flags}`.
Nút lời khai chỉ dịch điểm gợi ý trong [P25,P75]; license/bundle nhân hệ số công khai;
mismatch text≫evidence → confidence `low` + cap giá theo evidence + flag
`text_evidence_mismatch`; user sửa prefill → log `data/corrections.jsonl`.

**Hiệu năng production (đo 2026-07-12, 1 process):** `suggest()` p50 0,1ms / p99 0,8ms,
~4.800 req/s với 100 luồng đồng thời — dư cho >1.000 user. Artifact + stats guard load
1 lần lúc startup (warmup trong router, ~0,5s; stats precompute ở `models/mismatch_stats.json`
do train.py sinh); singleton chống double-load; XGBoost predict ghim `n_jobs=1` tránh
chiếm hết core khi chạy song song. Service stateless → scale ngang bằng replica.

Data không commit lên git (xem `.gitignore`). Thiếu data → bỏ file vào `app/pricing/data/`
đúng tên thư mục (chạy `--check`), hoặc `--fetch` với Kaggle key. **Không tự sinh data thay thế.**

## Cấu trúc

```
app/pricing/
├── config.py            # SEED, tỷ giá, ngưỡng, PROXY_ANCHORS, hệ số U2c — mọi hằng số ở đây
├── src/
│   ├── data/            # download.py, ingest.py (+subcategory/description/effort_labels v3),
│   │                    #   make_synthetic.py (demo-only)
│   ├── features/        # build_features.py (2 mode + subcategory U3), comps.py (U1 k-NN LOO),
│   │                    #   text_features.py (U2a parser + proxy U2c), mismatch.py (§6B)
│   └── models/          # baselines.py (+median_subcategory), train.py (XGB + conformal),
│                        #   effort_model.py (U2b), evaluate.py (v2), evaluate_v3.py (E2)
├── schemas.py           # Pydantic biên API — 4 nút U2c + evidence + declared_by/flags
├── service.py           # 3 tầng pricing_source + prefill/nút bấm + mismatch guard + corrections
├── router.py            # POST /suggest-price, POST /job-budget, GET /health (mount /api/v1/pricing)
├── job_budget.py        # ADR-013: ngân sách job = đơn giá ngày công VN × ngày công (lùi dần theo nhóm)
├── vn_day_rates.json    # đơn giá: lương trung vị TopCV 2025–2026, soạn tay, mỗi ô có nguồn
├── job_estimate_tables.json  # giờ công từ hợp đồng thật, commit cùng code; build: python -m app.pricing.src.job_budget.build
├── notebooks/           # 01 (🔴A) · 02 (🔴D) · 03 demo · 04 (🔴E0) · 04b (🔴E0.5) · 05 (🔴E2)
├── tests/               # 78 test: v2 (34) + comps/text/effort/no-leak/buttons/mismatch (v3)
├── data/                # raw 5 nguồn + interim/ + splits/ + corrections.jsonl (gitignore)
├── models/              # artifact + metadata.json (serving_model, conformal_tails) (gitignore)
└── reports/             # ingest_log, metrics, signal_audit, feature_utility, metrics_v3
```

Quyết định serve đọc từ `models/metadata.json → serving_model` + `beats_baseline`
(evaluate_v3.apply_serving_decision ghi sau GATE E2) — service tự chuyển tầng.
