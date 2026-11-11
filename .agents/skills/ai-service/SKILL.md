# SKILL: AI Service Development

## Khi nào dùng skill này?
- Code trong `services/ai-service/`
- Train hoặc update AI models
- Viết pipeline cho matching, similarity, pricing

---

## Nguyên tắc: baseline trước, đo rồi mới chọn

Mọi lựa chọn model ở đây đều qua benchmark: model phức tạp chỉ được serve khi thắng baseline
vượt ngưỡng chốt TRƯỚC khi nhìn số. Vì vậy matching dùng BM25 làm lõi (không phải SBERT) và
pricing serve baseline median theo subcategory (không phải XGBoost). Muốn đổi model → chạy lại
benchmark của module đó, ghi số vào `reports/` hoặc `evaluation/results/`, rồi mới đổi.

---

## Stack
- Python 3.11 · FastAPI + uvicorn · pydantic v2 · pytest · ruff · Docker
- Matching: `rank-bm25`, `transformers` (Helsinki-NLP/opus-mt-vi-en), `sentence-transformers` + `faiss-cpu` (fallback)
- Similarity: `tree-sitter` + `tree-sitter-language-pack`, `datasketch` (MinHash-LSH)
- Pricing: pandas, scikit-learn, `xgboost-cpu` (khung `marketplace_mode`, chưa serve), pyarrow
- Queue: `aio-pika` (RabbitMQ)

---

## 3 Module AI — chi tiết ở README của từng module (nguồn sự thật)

### Matching — `app/matching/` ([README](../../../services/ai-service/app/matching/README.md))
```
Query EN                → BM25 ─────────────────┐
Query VI (có/không dấu) → SBERT đa ngôn ngữ ────┼→ re-rank có trọng số → top-K + lý do
   └ SBERT không nạp được → dịch vi→en → BM25 ──┘   (skill 0.40, retrieval 0.40,
                                                     rating 0.12, completion 0.08)
```
- Định tuyến tiếng Việt theo ADR-042 (đo trong `evaluation/nckh_matching_eval.ipynb`); `/score` vẫn dịch vi→en → BM25.
- Index freelancer cập nhật live từ event `profile.match_card` (user-service).
- Re-ranker là công thức trọng số cố định, không học máy.

### Similarity — `app/similarity/` ([module3 README](../../../services/ai-service/app/similarity/module3_code/README.md))
```
Source code → tree-sitter normalize → winnowing fingerprints
           → MinHash-LSH ∪ inverted index (Stage 1) → AST/token verify + dòng trùng (Stage 2)
```
- Chỉ source code (15 ngôn ngữ). Không có so khớp ảnh/audio/document.
- Kết quả là **mức nghi ngờ**: `is_suspect`, `score`, `level`, `matched_source`, `matched_spans`.
  Kết luận vi phạm thuộc dispute-service (người + jury). Router chủ động chặn mọi response
  chứa `is_violation` — giữ nguyên ranh giới này.
- Tích hợp: consume `asset.uploaded` → publish `detection.completed` cho asset-service.

### Pricing — `app/pricing/` ([README](../../../services/ai-service/app/pricing/README.md))
- Asset: P25/P50/P75 (VND) từ baseline median theo subcategory + conformal range; 4 nút lời khai
  + mismatch guard ở tầng service. Giá là gợi ý cho seller, seller quyết định cuối.
- Job budget (ADR-013): đơn giá ngày công VN (`vn_day_rates.json`, TopCV) × ngày công từ hợp đồng thật (`job_estimate_tables.json`).

---

## API Endpoints (mount trong `main.py`)

```
POST /api/v1/matching/match               title, description, required_skills, top_k
POST /api/v1/matching/freelancer/register
GET  /api/v1/matching/health
GET  /api/v1/similarity/status
POST /api/v1/similarity/check             text, lang
POST /api/v1/pricing/suggest-price        asset_type (+ field tùy chọn)
POST /api/v1/pricing/job-budget           category, level, title, skills, effort_days
GET  /api/v1/pricing/health
```
ai-service không tự xác thực. Gateway chỉ mở `/matching/match` và `/pricing/job-budget`
(bắt đăng nhập, 30 lượt/phút/account); route mới phải thêm ở `api-gateway` kèm auth + limiter.

---

## Performance
- Load model một lần lúc startup; model dịch vi→en nặng nên warm-up khi `TRANSLATOR_WARMUP=1`.
- Target: matching < 500ms, pricing p99 < 1ms (đo thật trong README pricing).

---

## Evaluation Metrics (PHẢI báo cáo)
- Matching: NDCG@10, MRR, P@K + Wilcoxon; latency P50/P95/P99
- Similarity: Precision, Recall, F1, precision@0.8, coincidental flag-rate
- Pricing: MedAE, within-subcategory lift (≥10% mới thay baseline), Spearman, coverage [P25,P75]
