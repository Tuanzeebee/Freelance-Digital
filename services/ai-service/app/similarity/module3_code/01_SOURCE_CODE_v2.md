# Module 3 — Source Code Similarity Detection (v2)
## Task spec cho Claude Code — THỰC THI TRƯỚC, CHUYÊN SÂU, REPRODUCIBLE

> **Vai trò của bạn (Claude Code):** kỹ sư senior về *program analysis + information retrieval*.Code không chỉ cho "chạy được" mà còn phải. Code cho **đúng phương pháp, bảo vệ được trước hội đồng, số đo trung thực và tái lập được (reproducible)**.
>
> **v2 thay đổi gì so với v1:** giữ nguyên toàn bộ phương pháp luận (v1 đã đúng). Chỉ **lấp các lỗ đặc tả thực thi** khiến bạn phải tự đoán: tham số cụ thể (§9), seeding/reproducibility (§9), thuật toán `matched_spans` (§10), recipe dựng nhóm `coincidental` (§11), setup tree-sitter + môi trường (§12), và **hợp đồng tích hợp vào monorepo FDASmart** (§13). Khôi phục §5 (kiến trúc index) bị rơi ở v1.
>
> **Kỷ luật thực thi (bắt buộc):** dừng ở mỗi **Acceptance gate** (A/B/C/D), chạy `pytest` của phase đó, báo cáo kết quả rồi mới sang phase sau. KHÔNG sinh toàn bộ file một lượt.

---

## 0. TỰ PHÂN TÍCH LỖI (đọc trước, cấm lặp lại)

Bản nháp đầu tiên mắc 3 lỗi phương pháp. Mọi dòng code phải tránh:

1. **Đánh giá vòng tròn (circular evaluation).** Cấm tạo cặp "đạo nhái" bằng đúng phép biến đổi (rename biến, reorder) rồi dùng detector (vốn chuẩn hóa để hủy đúng phép đó) để "chứng minh" F1 cao. Cặp tự sinh CHỈ dùng làm `ablation/stress-test`, KHÔNG phải metric chính.
2. **Similarity ≠ Violation.** `score > threshold` chỉ tạo **CỜ NGHI NGỜ** (`is_suspect`), không kết luận vi phạm. Hai người giải cùng một bài toán rất giống nhau nhưng KHÔNG đạo nhái.
3. **Nhãn bịa + dữ liệu bimodal.** Cấm gán `similarity = random.uniform(...)`. Cấm dataset chỉ có positive 85–100% và negative 0–30% (khoảng trống giữa khiến mọi threshold đều thắng). Phải có vùng xám và hard negative.

Hai bug kỹ thuật bắt buộc tránh:
- KHÔNG dùng `hash()` builtin của Python cho fingerprint (bị randomize giữa process → không reproducible). Dùng `hashlib.blake2b`.
- KHÔNG dùng `ast.parse` cho đa ngôn ngữ (chỉ chạy Python). Dùng **tree-sitter**.

---

## 1. PHẠM VI ĐÃ CHỐT

- **Đa ngôn ngữ mô hình (A) song song:** so Python↔Python, Java↔Java, C++↔C++… CHỈ so trong cùng một ngôn ngữ. KHÔNG cross-language (Python→Java) ở bản này.
- **Bài toán:** similarity **retrieval** (1 file mới vs cả kho), không phải pairwise O(N²), không phải classification học có giám sát.
- **Output mỗi lần chấm:** `{ score: 0..1, matched_source, matched_spans[], tier, is_suspect: bool }`. `is_suspect` KHÁC `is_violation` (xem §13).

---

## 2. KIẾN TRÚC (tách front-end theo ngôn ngữ khỏi core bất biến)

```
[Front-end / ngôn ngữ]              [Core language-agnostic]
Python ─┐
Java   ─┤ tree-sitter parse   →   Normalized token stream
C/C++  ─┤ chuẩn hóa: ID→<ID>,     → Winnowing fingerprint (blake2b)
Go/JS  ─┤ literal→<LIT>,          → MinHash-LSH index  (Stage 1: retrieval)
Rust  ─┘ giữ control-flow        → AST/token verify   (Stage 2: scoring)
                                  → matched spans + score
```

**Hai tầng, độ portable khác nhau (khai báo trung thực):**
- Tầng **Token + Winnowing**: portable mọi ngôn ngữ (tầng "hỗ trợ N ngôn ngữ", nơi JPlag/MOSS chạy).
- Tầng **AST structural**: phụ thuộc ngôn ngữ; làm sâu cho ngôn ngữ ưu tiên (Java, C/C++).

**Two-stage:**
- **Stage 1 — Retrieval:** MinHash-LSH trên winnowing fingerprint → top-K ứng viên (scale, không O(N²)).
- **Stage 2 — Verification:** chỉ trên top-K → AST normalize + token alignment → score + đoạn khớp (bằng chứng).

Điểm kết hợp tự điều chỉnh theo tầng có sẵn (**các trọng số dưới đây là giá trị KHỞI TẠO, phải tune lại trên validation — xem §6, §9**):
- Có parser AST: `score = 0.4*ast + 0.3*token + 0.3*winnow`
- Không có parser: `score = 0.5*token + 0.5*winnow`
- LUÔN ghi `tier` (số tầng dùng) vào output.

---

## 3. CẤU TRÚC REPO

```
module3_code/
├── data/
│   ├── raw/            # dataset tải về (IR-Plag, ConPlag, SOCO, CodeNet subset...)
│   ├── interim/        # đã parse/normalize
│   └── splits/         # train/val/test theo CẶP (pair-level split)
├── src/
│   ├── frontend/
│   │   ├── registry.py   # map đuôi file → ngôn ngữ → grammar tree-sitter
│   │   └── normalize.py  # node type → token chung; ID/LIT masking
│   ├── core/
│   │   ├── winnow.py     # k-gram + winnowing, hash = blake2b
│   │   ├── lsh.py        # MinHash-LSH index (Stage 1), có seed
│   │   ├── ast_sim.py    # AST structural similarity (Stage 2)
│   │   ├── token_sim.py  # token n-gram alignment (Stage 2)
│   │   ├── spans.py      # tính matched_spans (bằng chứng) — xem §10
│   │   └── score.py      # fusion + tier logic
│   ├── pipeline/
│   │   ├── ingest.py       # đọc dataset → interim (schema chung §4)
│   │   ├── build_negatives.py # dựng nhóm coincidental từ CodeNet/GCJ — xem §11
│   │   ├── index_build.py  # dựng LSH index cho "kho"
│   │   ├── query.py        # 1 file → retrieval → verify → result
│   │   └── evaluate.py     # protocol đánh giá không rò rỉ (§6)
│   ├── config.py           # RANDOM_SEED, tham số winnow/lsh/fusion — xem §9
│   └── api/
│       └── app.py          # FastAPI: POST /check, GET /health (§13)
├── tests/
│   ├── test_normalize.py
│   ├── test_winnow_reproducible.py  # PHẢI reproducible giữa process
│   ├── test_lsh_recall.py
│   ├── test_spans.py                # matched_spans map đúng dòng
│   ├── test_no_leakage.py           # không rò rỉ split
│   └── test_api.py
├── reports/            # kết quả eval (json + bảng)
├── requirements.txt    # đã pin — xem §12
└── README.md
```

---

## 4. THỨ TỰ THỰC THI: DATA → PIPELINE → CODE → API → TEST

### Phase A — DATA (làm trước tiên: có dữ liệu thật rồi mới code)

1. Tải **Tier 1** (nhãn plagiarism thật):
   - **IR-Plag** (Java): https://github.com/oscarkarnalim/sourcecodeplagiarismdataset (`IR-Plag-Dataset.zip`) — *tải thẳng qua GitHub, tự động được.*
   - **ConPlag** (Java): https://zenodo.org/records/7332790 (`conplag.zip`, bản đã bỏ template) — *tải thẳng qua Zenodo, tự động được.*
   - **SOCO PAN@FIRE 2014** (C/C++, Java): https://pan.webis.de/fire14/pan14-web/ — ⚠️ **CẦN ĐĂNG KÝ (click-through). Không tự động tải được — DỪNG và yêu cầu user tải tay vào `data/raw/soco/`.**
2. Tải **hard negatives** (same-problem): IBM CodeNet https://github.com/IBM/Project_CodeNet (subset) hoặc Google Code Jam https://github.com/jur1cek/gcj-dataset. POJ-104 (CodeXGLUE, mirror HF `google/code_x_glue_cc_clone_detection_poj104`) dùng cho retrieval same-problem C/C++.
   - ⚠️ **The Stack** cần đồng ý điều khoản HuggingFace → nếu dùng làm negative "unrelated" thì đánh dấu gated, ưu tiên `the-stack-smol`. **BigCloneBench** có nghiên cứu "Considered Harmful for ML" (nhiều cặp trùng tên biến gây lệch) → nếu dùng, đo recall **theo clone type**, đừng lấy F1 tổng.
3. Viết `src/pipeline/ingest.py` chuẩn hóa mọi dataset về schema chung:
   `{id, lang, path, text, problem_id?}` + bảng nhãn cặp `{id_a, id_b, label∈{0,1}, plag_level?, group∈{obfuscated,reimplemented,coincidental,unrelated}}`.
4. Dựng nhóm `coincidental` bằng `src/pipeline/build_negatives.py` theo recipe **§11**.
5. Chia **train/val/test theo CẶP** (một file không xuất hiện ở cả train và test — chống rò rỉ), **có seed** (§9). Lưu `data/splits/`.

**Acceptance A:** `python -m src.pipeline.ingest` in thống kê số cặp mỗi `group` và mỗi ngôn ngữ; **có mặt nhóm `coincidental`** (bẫy false-positive). Thiếu nhóm coincidental → DỪNG, bổ sung từ CodeNet/GCJ. Chạy lại 2 lần cho **cùng một split** (nhờ seed).

### Phase B — PIPELINE + CODE (mỗi bước có test trước khi qua bước sau)

1. `frontend/normalize.py` (+ `registry.py`): tree-sitter parse Python/Java/C/C++/JS/Go → token stream chuẩn hóa. **Fallback graceful:** chưa có grammar → chỉ token regex (tier thấp hơn), KHÔNG crash.
2. `core/winnow.py`: k-gram (`k` theo §9), winnowing window (`w` theo §9), hash `blake2b`. → `test_winnow_reproducible.py` PASS (2 process, cùng input, cùng fingerprint).
3. `core/lsh.py`: MinHash-LSH **có seed** (§9); API `add(doc)`, `query(doc)->candidates`. → `test_lsh_recall.py` (recall@K trên positive đã biết ≥ ngưỡng §9).
4. `core/ast_sim.py` + `core/token_sim.py`: chấm điểm chi tiết + trả token alignment.
5. `core/spans.py`: tính `matched_spans` theo **§10**. → `test_spans.py` PASS.
6. `core/score.py`: fusion + tier logic.
7. `pipeline/index_build.py` + `pipeline/query.py`: ghép Stage1→Stage2.

**Acceptance B:** `python -m src.pipeline.query --file X` trả JSON đúng schema §1, có `matched_spans` (span map đúng số dòng), có `tier`.

### Phase C — API

- `api/app.py` (FastAPI): `POST /check` nhận file/text + lang → gọi `query.py`; `GET /health`.
- Trả đúng schema, kèm `is_suspect` (**KHÔNG trả `is_violation`** — §13).

**Acceptance C:** `uvicorn` chạy; `POST /check` với 1 file demo trả kết quả < vài giây (đã qua LSH, không quét toàn kho).

### Phase D — TEST + EVALUATE

- Chạy unit tests (`pytest`).
- Chạy `pipeline/evaluate.py` theo protocol §6 → xuất `reports/eval_tier1.json` + bảng.

**Acceptance D:** báo cáo có precision/recall/F1 + `precision@high-threshold` trên **test**, confusion matrix, **recall tách theo group**, và **điểm trung bình nhóm coincidental** (phải thấp & ít bị gắn cờ).

---

## 5. KIẾN TRÚC TÌM KIẾM / INDEX (khôi phục — trả lời "so với cái gì?")

Không có tầng index thì hệ thống không scale (bản nháp cũ chỉ có `detect(a, b)` so 2 file). Với source code:

| Biểu diễn | Index truy hồi nhanh | Vai trò |
|---|---|---|
| Tập fingerprint (winnowing, blake2b) | **MinHash-LSH** (`datasketch`) hoặc inverted index fingerprint→doc | Stage 1: lấy top-K ứng viên, bỏ O(N²) |
| Token stream chuẩn hóa | (chỉ tính trên top-K) | Stage 2: alignment + score + spans |

`index_build.py` nạp cả "kho" vào LSH một lần; `query.py` mỗi file mới chỉ truy vấn LSH → **top-K** → verify. Ghi rõ `K` (§9) và số ứng viên thực tế vào log để giải trình.

---

## 6. PROTOCOL ĐÁNH GIÁ (KHÔNG RÒ RỈ — bắt buộc)

1. Chọn threshold + trọng số fusion **CHỈ trên validation** (max F1 hoặc max precision@high-recall).
2. Báo cáo **CHỈ trên test** (không đụng test khi tune). `test_no_leakage.py` kiểm tra không có file chung giữa splits.
3. Đo trên 4 nhóm, báo riêng: `obfuscated` (positive dễ) · `reimplemented` (positive khó) · `coincidental` (hard negative — cùng bài, độc lập) · `unrelated` (negative dễ).
4. Báo cáo **precision, recall, F1, và precision@high-threshold**. KHÔNG chỉ báo F1.
5. Nếu F1 ~ 1.0: coi là **cờ đỏ nghi ngờ dữ liệu quá dễ** (benchmark demo 240 cặp đã cho F1=1.000 chính vì vậy). Kiểm tra lại nhóm coincidental, viết nhận xét trung thực trong report. Kỳ vọng: khi thay bằng dữ liệu Tier-1 thật, điểm nhóm `coincidental` **tăng** và precision **tụt** — báo cáo đúng con số đó, không giấu.
6. Cặp tự sinh (rename/reorder) chỉ chạy trong `ablation` riêng, report degradation theo từng phép biến đổi.

---

## 7. DEFINITION OF DONE
- [ ] End-to-end: data → index → query → api → test bằng lệnh trong README.
- [ ] `test_winnow_reproducible.py` PASS (fingerprint tất định) **và** split + LSH tái lập được nhờ seed (§9).
- [ ] Có số Tier-1 thật trên IR-Plag/ConPlag (Java) + SOCO (C), báo cáo theo nhóm.
- [ ] Output tách `is_suspect` khỏi `is_violation`; có `matched_spans` (map đúng dòng) làm bằng chứng.
- [ ] Đa ngôn ngữ (A) song song hoạt động; ngôn ngữ chưa có parser vẫn chạy tier token+winnow.
- [ ] README ghi rõ GIỚI HẠN: không cross-language; ngôn ngữ Tier-2 chỉ kiểm chứng gián tiếp; và **hợp đồng tích hợp §13**.

## 8. CẤM (anti-goals)
- Cấm số liệu tự bịa / nhãn random.
- Cấm đánh giá trên chính cặp mình sinh ra.
- Cấm kết luận "vi phạm" tự động từ score.
- Cấm `hash()` builtin cho fingerprint; cấm `ast.parse` cho ngôn ngữ ngoài Python.

---

# PHỤ LỤC (v2 — phần lấp lỗ)

## 9. THAM SỐ CỤ THỂ + REPRODUCIBILITY (đặt hết trong `src/config.py`)

**Giá trị mặc định (init) — tune lại trên validation, đừng hard-code kết quả:**

| Tham số | Mặc định | Ghi chú |
|---|---|---|
| `RANDOM_SEED` | `42` | Dùng cho MinHash permutation, split, mọi random sampling |
| Winnowing `k` (k-gram token) | `5` | Bắt được match ≥ `k+w-1 = 8` token |
| Winnowing `w` (window) | `4` | |
| MinHash `num_perm` | `128` | `datasketch.MinHash(num_perm=128)` — **seed cố định** |
| LSH threshold (Stage 1) | `0.4` | Thiên về **recall** (thà lấy dư ứng viên) |
| `top_K` | `20` | Số ứng viên đưa sang Stage 2 |
| Fusion (có AST) | `0.4/0.3/0.3` | AST/token/winnow — **init**, max-F1 trên val |
| Fusion (không AST) | `0.5/0.5` | token/winnow |
| Decision threshold | tune trên val | Benchmark demo cho `t≈0.57`; kỳ vọng vùng `0.5–0.7` |
| `test_lsh_recall` ngưỡng | `recall@K ≥ 0.95` | Trên positive đã biết |

**Reproducibility bắt buộc:**
- Fingerprint: `hashlib.blake2b` (KHÔNG `hash()` builtin).
- MinHash: khởi tạo với seed cố định (không để permutation random mỗi run) → LSH tái lập.
- Split train/val/test: `random.Random(RANDOM_SEED)` hoặc `numpy` seeded → cùng seed ra cùng split.
- Ghi seed + tham số vào `reports/eval_tier1.json` để giải trình.

## 10. THUẬT TOÁN `matched_spans` (bằng chứng)

Output "vi phạm" phải có bằng chứng đọc được, không chỉ một con số.

1. **Stage 1 (winnowing):** khi build fingerprint, giữ map `fingerprint_hash → (doc_id, line_start, line_end)` (mỗi k-gram token biết mình trải trên những dòng nào của source gốc). Với cặp (query, candidate), lấy **giao fingerprint**, gom về các khoảng dòng trên **cả hai phía**, **merge các khoảng liền/chồng nhau** → danh sách span thô.
2. **Stage 2 (token alignment):** `difflib.SequenceMatcher(None, tokens_a, tokens_b).get_matching_blocks()` trên token stream đã chuẩn hóa → các block khớp; map chỉ số token ngược về `(line_start, line_end)` trong source gốc của mỗi file.
3. **Kết quả:** `matched_spans = [{ a: [l1,l2], b: [l3,l4] }, ...]`, ưu tiên span từ Stage 2 (chính xác hơn), bổ sung span Stage 1 nếu Stage 2 không phủ.

**`test_spans.py`:** với một cặp đã biết đoạn chép nằm ở dòng X–Y, span trả về phải phủ đúng vùng đó (không lệch file, không map sai dòng).

## 11. RECIPE DỰNG NHÓM `coincidental` (hard negative)

Đây là nhóm quan trọng nhất về mặt học thuật (đo false-positive = đo "buộc tội oan"). `build_negatives.py`:

1. Nguồn: CodeNet hoặc GCJ hoặc POJ-104. Nhóm submission theo `problem_id`.
2. Trong mỗi `problem_id`, lấy các submission **khác tác giả / khác submission_id**, **đều là bài Accepted** (giải đúng, nên có logic tương tự — đây chính là cái làm chúng "coincidentally similar").
3. Sample cặp `(id_a, id_b)` từ đó → `label=0, group=coincidental`.
4. **Cap số cặp mỗi problem** (vd ≤ 10) để không một bài nào áp đảo → tránh lệch phân phối.
5. (Tùy chọn phòng nhiễm bẩn) Bỏ cặp giống nhau ở mức exact-match cực cao (có thể là trùng lặp thật, không phải "giải độc lập").
6. **TUYỆT ĐỐI không gán nhãn "vi phạm" cho nhóm này** — cùng bài toán ≠ đạo nhái.

## 12. MÔI TRƯỜNG + `requirements.txt` (pin để chạy trên WSL)

- Python **3.11**.
- Pin (điều chỉnh version theo bản mới nhất còn hoạt động):
  - `tree-sitter` + `tree-sitter-language-pack` (**wheel dựng sẵn** — tránh phải có compiler C trên Windows/WSL). Nếu dùng `tree-sitter-languages` cũ thì chấp nhận rủi ro build.
  - `datasketch` (MinHash-LSH)
  - `fastapi`, `uvicorn[standard]`, `pydantic`
  - `numpy`
  - `pytest`
  - (`blake2b`, `difflib` là **stdlib** — không cần cài)
- Ghi lệnh cài + lệnh chạy end-to-end vào README.
- Nếu grammar tree-sitter của ngôn ngữ nào chưa nạp được → **degrade sang token regex**, log `tier` thấp hơn, KHÔNG crash.

## 13. HỢP ĐỒNG TÍCH HỢP FDASmart (khai báo ranh giới ngay, wiring sau)

Module 3 nằm trong monorepo Turborepo của FDASmart, cạnh `ai-service` (Python FastAPI) và `blockchain-service` (Go). **Task này chỉ cần dựng đúng contract `/check`; nối dây để sau — nhưng phải giữ đúng ranh giới:**

- Module 3 (`POST /check`) chỉ trả **`is_suspect` + score + matched_source + matched_spans + tier**. **KHÔNG bao giờ** trả `is_violation`.
- Quyết định **vi phạm** là việc của tầng trên: bằng chứng nguồn "ai đăng ký trước" = **hash + timestamp on-chain** trong `AssetRegistry.sol` (Stake/Slash/Escrow), KHÔNG do Module 3 tính. Module 3 chỉ cung cấp *cờ nghi ngờ + bằng chứng đoạn khớp*.
- Luồng hệ thống: `upload → api-gateway → ai-service (gọi module3 /check) → nếu is_suspect: mở tranh chấp → oracle on-chain + human/jury → slash`. Ranh giới similarity≠violation được giữ **ở tầng hệ thống**, không chỉ trong code.
- Trong task này, `module3_code/` có thể là **package/service độc lập** phơi ra `/check`; `ai-service` sẽ mount như một router hoặc gọi nội bộ ở bước tích hợp sau. Đừng nhúng logic blockchain vào Module 3.

---

## GHI CHÚ CHO REVIEWER
- v2 **không đổi phương pháp** so với v1/Notion — chỉ chốt tham số, seeding, spans, coincidental recipe, môi trường, và ranh giới tích hợp.
- Nếu bất kỳ Acceptance gate nào không đạt: **DỪNG, báo cáo, chờ review** — không đi tiếp bằng cách hạ chuẩn.
