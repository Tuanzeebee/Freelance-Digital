# Module 3 — Source Code Similarity Detection

Two-stage source-code similarity engine (spec `01_SOURCE_CODE_v2.md`):
tree-sitter normalization → winnowing fingerprints (blake2b) → hybrid
MinHash-LSH + inverted-index retrieval (Stage 1) → AST/token verification with
line-level evidence (Stage 2). Exposes `POST /check` returning a **suspicion
flag** — never a violation verdict (§13).

## Cài đặt (Windows, Python 3.11)

```bash
cd services/ai-service/app/similarity/module3_code
py -3.11 -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
```

Datasets đã nằm sẵn trên đĩa (không tải lại): `data/IR-Plag/`, `data/ConPlag/`,
`data/fire14_dataset/` (SOCO — bản gated, tải tay), `CodeNet_subset/`.
Đường dẫn khai báo trong `src/config.py:DATASET_PATHS`.

## Chạy end-to-end

```bash
# Phase A — data: ingest Tier-1, dựng coincidental (§11), split theo cặp (seed 42)
.venv/Scripts/python -m src.pipeline.ingest
.venv/Scripts/python -m src.pipeline.build_negatives
.venv/Scripts/python -m src.pipeline.make_splits
.venv/Scripts/python -m src.pipeline.corpus_extra   # kho Tier-2 langs (không đụng eval)

# Phase B — index + query 1 file
.venv/Scripts/python -m src.pipeline.index_build
.venv/Scripts/python -m src.pipeline.query --file <path>.java --exclude-self

# Phase C — API
.venv/Scripts/python -m uvicorn src.api.app:app --port 8341
# GET  /        trang test upload (mở http://127.0.0.1:8341/ trong browser)
# GET  /health
# POST /check   JSON {"text": "...", "lang": "java"}  hoặc multipart file=...
# POST /check/zip        multipart 1 file .zip (≤100MB) -> 202 {job_id, poll}
# GET  /check/zip/{id}   poll: {status, progress{done,total}, result khi done}

# Phase D — đánh giá (tune trên val, báo cáo trên test) + ablation riêng
.venv/Scripts/python -m src.pipeline.evaluate     # -> reports/eval_tier1.json
.venv/Scripts/python -m src.pipeline.ablation     # -> reports/ablation.json (cách ly)

# Tests
.venv/Scripts/python -m pytest
```

Notebooks (`notebooks/phaseA_data_stats.ipynb`, `notebooks/phaseD_eval.ipynb`)
chỉ trực quan hóa — mọi logic nằm trong `src/`, pipeline chạy được không cần notebook.

## Kết quả Tier-1 (test split, seed 42 — chi tiết `reports/eval_tier1.json`)

precision 0.754 · recall 0.879 · F1 0.812 · precision@0.8 0.973.
Theo nhóm: obfuscated recall 0.92, reimplemented recall 0.56 (positive khó),
coincidental flag-rate 12% (mean score 0.29), unrelated flag-rate 0.

## Hiệu năng serving (sơ đồ đầy đủ: `FLOW.md`)

`/check` (kho 6.630 docs): 2,7KB → 0,7s · 155KB → 1,8s · 1MB → 3,5s ·
**5MB → 5,4s · 10MB → 9,4s** (upload cap 10MB, `config.MAX_TEXT_BYTES`).
Cơ chế: candidate streams precompute trong index (không re-parse), upper-bound
pruning (quick_ratio), time budget 3s (`meta.budget_exhausted`), **window
mode** cho upload > 20k tokens — chỉ align vùng quanh fingerprint chung, score
chuyển ngữ nghĩa sang containment (đúng cho partial reuse; `meta.window_mode`),
winnowing numpy không materialize object cho stream lớn, và **không truncate
input** — code chép ở CUỐI file 10MB vẫn bị phát hiện
(`tests/test_accuracy_cases.py` khóa hành vi này).

## GIỚI HẠN (khai báo trung thực)

- **Không cross-language** (Python↔Java, v.v.) — chỉ so trong cùng ngôn ngữ (§1).
- **15 ngôn ngữ nhận upload**: java, c, c++, python (Tier-1 — có nhãn thật,
  có metrics) · go, js, ruby, rust, kotlin, php, scala, haskell, ocaml, d
  (Tier-2 — kho 800 files CodeNet/ngôn ngữ qua `corpus_extra.py`, tree-sitter
  tier 3, KHÔNG có nhãn eval → kiểm chứng gián tiếp) · c# (Tier-2, regex
  fallback `tier=2` vì pack chưa có grammar). Ngôn ngữ ngoài danh sách degrade
  regex, không crash.
- **Similarity ≠ Violation (§13):** `/check` trả `is_suspect + score +
  matched_source + matched_spans + tier`, KHÔNG BAO GIỜ `is_violation`.
  Quyết định vi phạm thuộc tầng trên: bằng chứng "ai đăng trước" là hash +
  timestamp on-chain (`AssetRegistry.sol`) + luồng dispute/jury. Với bài toán
  tầm thường, hai lời giải độc lập có thể trùng 100% sau chuẩn hóa — nhóm
  `coincidental` tồn tại để đo đúng rủi ro buộc tội oan này.
- Stage-1 có trần recall 0.989 trên train: 10 cặp SOCO không chia sẻ
  fingerprint nào ở `k=5, w=4`.
- Cặp tự sinh (rename/relit/comment) chỉ nằm trong `reports/ablation.json`,
  không bao giờ vào metric chính (§0.1).

## Upload ZIP cả project (`/check/zip`)

Một request = **đúng 1 file .zip ≤ 100MB** (`config.ZIP_*`). Archive được quét
**trong RAM, không giải nén ra đĩa** (`src/pipeline/zip_scan.py`) — zip-slip vô
hại by construction, không rác temp. Đệ quy mọi thư mục lồng nhau; chỉ nhận
đuôi file thuộc `config.EXT_LANG`; tự bỏ qua node_modules/.git/build/dist/
__pycache__/venv…, file minified, file rỗng, file nhị phân (sniff NUL — không
tin đuôi file), symlink, member >10MB, path `..`/tuyệt đối. Guard zip-bomb:
tổng dung lượng giải nén khai báo ≤ 500MB, tối đa 2.000 source files.

Xử lý **bất đồng bộ** đúng convention platform (202 Accepted): job queue
in-process (`src/api/jobs.py`, 2 workers, TTL kết quả 1h, budget 10 phút/job →
`partial=true` nếu vượt); client poll `GET /check/zip/{job_id}` nhận
`progress{done,total}` để vẽ progress bar. Mỗi file bên trong đi qua đúng
engine `/check` (budget 3s/file). Kết quả: summary (scanned/skipped/suspects/
max_score) + per-file score, file nghi ngờ kèm matched_source + spans (cap 20).
Ở scale production: cùng contract này map sang RabbitMQ (job) + Redis (status,
TTL) + notification-service (WebSocket notify) — không đổi HTTP surface.

## Tích hợp FDASmart (§13)

Module độc lập, không chứa logic blockchain. `ai-service` sẽ mount router hoặc
gọi nội bộ `/check` ở bước tích hợp sau. Rate limit đặt tại api-gateway.
Luồng: upload → api-gateway → ai-service (`/check`) → nếu `is_suspect`:
mở tranh chấp → oracle on-chain + human/jury → slash.
