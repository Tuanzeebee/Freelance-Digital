# Module 3 — Text Flow: DATA → PIPELINE → API (chuẩn học thuật AI/ML)

Sơ đồ chữ toàn hệ thống, kèm các chốt kỷ luật học thuật (chống rò rỉ, tune đúng
split, ablation cách ly, reproducibility). Mọi hộp đều là module chạy được độc
lập trong `src/` — xem lệnh trong `README.md`.

```text
════════════════════════════ 1. DATA LAYER (Phase A) ════════════════════════════

  IR-Plag (Java)        ConPlag (Java)         SOCO FIRE'14 (Java+C)    CodeNet
  case-01..07           labels.csv 911 cặp     qrel train/test          4053 bài
  L1-L6 + non-plag      verdict ∈ {0,1}        (dataset thật, gated)    metadata
       │                     │                        │                     │
       ▼                     ▼                        ▼                     ▼
  ┌───────────────────────────────────────────────┐   ┌────────────────────────────┐
  │ src/pipeline/ingest.py                        │   │ src/pipeline/               │
  │  chuẩn hóa về SCHEMA CHUNG (§4):              │   │   build_negatives.py (§11)  │
  │  files: {id, lang, path, text, problem_id?}   │   │  Accepted-only, khác tác    │
  │  pairs: {id_a, id_b, label, group}            │   │  giả, cap 10 cặp/problem,   │
  │  group: obfuscated | reimplemented |          │   │  lọc trùng exact (blake2b)  │
  │         coincidental | unrelated              │   │  → coincidental + unrelated │
  │  id = blake2b(dataset:relpath)                │   │  KHÔNG BAO GIỜ nhãn         │
  └──────────────────┬────────────────────────────┘   │  "violation" cho nhóm này   │
                     │                                └──────────────┬─────────────┘
                     └───────────────┬───────────────────────────────┘
                                     ▼
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │ src/pipeline/make_splits.py — SPLIT THEO CẶP, CHỐNG RÒ RỈ (§6.2, §9)        │
  │  • đơn vị = union-find(problem/case ∪ cặp positive/coincidental)            │
  │  • 1 file KHÔNG BAO GIỜ xuất hiện ở 2 split  (tests/test_no_leakage.py)     │
  │  • seed 42 → 2 lần chạy byte-identical                                      │
  │  • cặp unrelated vắt ngang split → BỎ (log số lượng, không nhóm nào khác)   │
  └───────────────┬──────────────────────┬──────────────────────┬───────────────┘
                  ▼                      ▼                      ▼
             TRAIN 3.170            VAL 552                TEST 560
      (tune Stage-1: LSH/K)   (tune weights+threshold)  (BÁO CÁO — chạm đúng 1 lần)

════════════════════════ 2. REPRESENTATION + INDEX (Phase B) ═════════════════════

   source text ──► src/frontend/registry.py  (đuôi file → ngôn ngữ → grammar)
                   src/frontend/normalize.py (tree-sitter, KHÔNG ast.parse §0)
                          │   token chuẩn hóa: ID→<ID>, LIT→<LIT>, bỏ comment,
                          │   giữ control-flow; mỗi token nhớ (line_start,line_end)
                          │   grammar fail → regex fallback, tier↓, KHÔNG crash §12
                          ▼
                   src/core/winnow.py — k-gram k=5, window w=4, hash blake2b (§9)
                          │   fingerprint = {hash, line span, token span}
                          ▼
       ┌──────────────────┴──────────────────────┐
       ▼ (build 1 lần: index_build.py)           ▼ (mỗi query)
  ┌──────────────────────────────────┐    ┌──────────────────────────────────────┐
  │ STAGE 1 — RETRIEVAL INDEX (§5)   │    │ STAGE 2 — VERIFICATION (chỉ top-K)   │
  │ src/core/lsh.py — HYBRID:        │    │ • winnow-Jaccard EXACT (từ fp sets   │
  │  • MinHash-LSH (128 perm,seed42) │    │   lưu sẵn trong index — 0 re-parse)  │
  │  • ∪ inverted index fp→doc,      │    │ • token_sim: SequenceMatcher trên    │
  │    rank max(containment, jacc)   │    │   int-id streams (precomputed)       │
  │  threshold 0.2, top-K 100        │    │ • ast_sim: chuỗi node-type (struct   │
  │  (tune trên TRAIN positives:     │───►│   ids precomputed)                   │
  │   recall@100 = 0.954 ≥ 0.95)     │    │ • PRUNING: bound lỏng→chặt           │
  │  docs.pkl: token/struct ids nén  │    │   (free → quick_ratio → ast)         │
  │  bằng vocab + array (no text)    │    │ • BUDGET 3s + window mode cho file   │
  └──────────────────────────────────┘    │   khổng lồ (containment, §ghi chú)   │
                                          │ • spans.py: bằng chứng dòng-với-dòng │
                                          │   Stage2 ưu tiên, Stage1 bù, cap 100 │
                                          └───────────────┬──────────────────────┘
                                                          ▼
                                    score = w_ast·ast + w_tok·token + w_win·winnow
                                    (trọng số + threshold: TUNE TRÊN VAL DUY NHẤT)

═══════════════════════════ 3. EVALUATION (Phase D, §6) ══════════════════════════

  VAL ──► evaluate.py: grid search (weights × threshold) → max F1
  │        chốt: ast/token/winnow = 0.2/0.1/0.7, threshold = 0.445
  ▼
  TEST ──► báo cáo MỘT LẦN: precision 0.754 · recall 0.879 · F1 0.812
  │        precision@0.8 = 0.973 · confusion matrix · recall TÁCH THEO GROUP
  │        coincidental: mean 0.29, flag-rate 12%  ← thước đo BUỘC TỘI OAN
  │        F1 ≈ 1.0 → cờ đỏ "data quá dễ" (§6.5) — không xảy ra, có vùng xám thật
  ▼
  reports/eval_tier1.json  (kèm SEED + toàn bộ tham số — tái lập được §9)

  [CÁCH LY] ablation.py — cặp TỰ SINH (rename/relit/comment) → ablation.json
            KHÔNG BAO GIỜ vào metric chính (chống đánh giá vòng tròn §0.1)

════════════════════════════ 4. SERVING (Phase C, §13) ═══════════════════════════

  client ──POST /check {text|file, lang}──► src/api/app.py (FastAPI)
                                              │  validate (400/413-style), 1MB cap
                                              │  CPU work → threadpool (event loop
                                              │  không bị block)
                                              ▼
                                        QueryEngine.check()
                                              │  đọc threshold+weights ĐÃ TUNE
                                              │  từ reports/eval_tier1.json
                                              ▼
        ┌── response envelope chuẩn platform ─────────────────────────────┐
        │ { success, data: { score, matched_source, matched_spans[],     │
        │   tier, is_suspect, meta{...} }, error, meta{ts, request_id} } │
        │                                                                 │
        │  ⚠ RANH GIỚI §13: KHÔNG BAO GIỜ trả is_violation.               │
        │  similarity ≠ violation — quyết định vi phạm ở TẦNG TRÊN:       │
        │  hash+timestamp on-chain (AssetRegistry.sol) + dispute/jury     │
        └─────────────────────────────────────────────────────────────────┘

  Luồng hệ thống FDASmart:
  upload → api-gateway → ai-service (gọi /check) → is_suspect?
        → mở tranh chấp → oracle on-chain + human/jury → slash (KHÔNG tự động)
```

## Hiệu năng serving (đo thật, sau tối ưu 2026-07-06)

| Upload | Trước | Sau | Ghi chú |
|---|---|---|---|
| 2,7 KB | 3,9 s | **0,69 s** | pruning loại 87/98 ứng viên trước khi align |
| 155 KB | 28 s | **1,76 s** | window mode; score 0.16→0.93 (bắt đúng containment) |
| 1 MB | 617 s | **3,5 s** | budget 3s + window; **~180× nhanh hơn** |
| 5 MB | (mù 95% file) | **5,4 s** | numpy winnowing, skip MinHash, không truncate |
| 10 MB | (mù 97% file) | **9,4 s** | copy ở CUỐI file vẫn bị bắt (score 0.63, suspect) |

Trước tối ưu, input bị cắt ở 200k token — code chép ở cuối file ≥1MB **vô hình**
(đo được: score 0.084, không cờ). Sau khi bỏ truncation: score 0.634, có cờ +
spans trỏ đúng vùng chép. Bất biến học thuật giữ nguyên: 41/41 pytest
(9 accuracy case E2E mới), metrics test identical (F1 0.8118), fingerprint/
split/LSH tái lập theo seed 42 (winnow numpy xác minh identical trên 200 docs).
