# AI Matching Module — Implementation Spec cho Claude Code

> File này dùng để Claude Code hiểu rõ bài toán, kiến trúc, và implement `ai-service` (FastAPI) cho AI Matching của Prova.
> **Phạm vi**: pipeline retrieval + re-ranking cho matching job ↔ freelancer. **KHÔNG** implement phần sinh dữ liệu bằng LLM (làm sau).
> **Nguồn căn cứ**: kết hợp (1) tài liệu kiến trúc semantic search do user cung cấp, và (2) kết quả benchmark thực nghiệm thật trong Notion "Capstone — Nền tảng Freelance Digital Assets phi tập trung" (mục 5.A). **(2) override (1) ở phần chọn thuật toán lõi** — đọc kỹ mục 1 trước khi code.

> **Cập nhật 11/11/2026 — ADR-042 thay phần tiếng Việt của mục 1 và luồng định tuyến ở mục 5.6:** khẳng định "dịch vi→en rồi BM25 thắng
> SBERT đa ngôn ngữ +35%" **không tái lập được** trên code Prova
> ([nckh_matching_eval.ipynb](./evaluation/nckh_matching_eval.ipynb)). Query tiếng Việt giờ đi
> SBERT đa ngôn ngữ trước; MT → BM25 là fallback. Phần tiếng Anh (BM25 + re-rank) không đổi.

---

## 1. Phát hiện quan trọng — ĐỌC TRƯỚC KHI CODE

Tài liệu kiến trúc gốc đề xuất **SBERT + FAISS dense retrieval** làm lõi. Nhưng benchmark thực nghiệm (105.382 job Upwork, 150 query tổng hợp, qrels chấm theo skill-overlap, đo NDCG@10/MRR/P@5) cho kết quả **ngược lại**:

| Phương pháp | NDCG@10 | MRR | P@5 |
|---|---|---|---|
| Random | 0.002 | — | — |
| **BM25** | **0.210** | 0.537 | 0.384 |
| SBERT (`multi-qa-MiniLM-L6-cos-v1`) | 0.127 | 0.439 | 0.224 |
| Hybrid (α=0.5) | 0.200 | — | — |
| Oracle (skill-Jaccard) | 0.915 | — | — |

- Hybrid (BM25+SBERT) nhỉnh hơn BM25 thuần ~+5%, nhưng kiểm định Wilcoxon **p=0.076, CI95% chạm 0** → chưa đủ ý nghĩa thống kê để khẳng định hybrid thắng.
- Trên query paraphrase / tiếng Việt: **BM25 sụp hoàn toàn trên tiếng Việt** (−96%, vì không trùng token). SBERT đa ngôn ngữ là lựa chọn **duy nhất trụ được trực tiếp** trên tiếng Việt, nhưng **dịch query sang tiếng Anh rồi chạy BM25 vẫn thắng SBERT đa ngôn ngữ** (+35% tương đối).

**⇒ Quyết định kiến trúc (bắt buộc tuân theo):**

```
Query tiếng Anh   → BM25 + skill re-rank
Query tiếng Việt  → Machine Translation (vi→en) → BM25 + skill re-rank
                     (SBERT đa ngôn ngữ chỉ dùng làm FALLBACK khi
                      MT service lỗi/offline, KHÔNG phải lõi)
```

**KHÔNG implement FAISS dense-vector-only pipeline làm lõi chính.** Đây là thay đổi so với bản kiến trúc gốc.

**Giới hạn cần biết** (để không hiểu sai kết luận): qrels benchmark định nghĩa relevance theo skill-overlap, nên kết quả "đo thiếu" phần lợi thế ngữ nghĩa thật sự của SBERT (đồng nghĩa, khái niệm mờ, câu mô tả tự nhiên không liệt kê skill rõ ràng). Kết luận đúng là "SBERT không được biện minh làm lõi **dưới định nghĩa relevance theo skill-overlap này**" — không phải "SBERT vô dụng tuyệt đối". Vẫn phải build đúng theo kiến trúc đã chốt ở trên vì đó là kết quả đo được, có thể tinh chỉnh sau khi có dữ liệu thật của Prova.

---

## 2. Bài toán là gì

Vẫn là bài toán **retrieval** (tìm ứng viên gần nhất), không phải classification (không train model output theo N freelancer, không cần retrain khi có freelancer mới). Điểm khác so với bản gốc: "gần nhất" được đo bằng **lexical relevance (BM25) + skill overlap**, không phải cosine similarity giữa dense vectors.

```
Job posting (title, description, required_skills, budget, experience_level)
      │
      ▼
Language detection (vi / en)
      │
      ├── en ──────────────────────────────┐
      │                                    ▼
      └── vi → MT (vi→en, vd opus-mt-vi-en) → BM25 index search (top-K)
                                             │
                                             ▼
                                   Skill re-rank layer
                                   (skill Jaccard overlap + rating + completion)
                                             │
                                             ▼
                                   Top-5 freelancer + lý do match
```

Thêm freelancer mới → chỉ cần thêm document vào BM25 index (không cần train/retrain gì).

---

## 3. Tech stack

- Python 3.11+, FastAPI
- `rank_bm25` (BM25Okapi) cho retrieval lõi — nhẹ, không cần server riêng. (Nếu sau này cần scale lớn, cân nhắc Elasticsearch/OpenSearch/Typesense, nhưng phase này dùng `rank_bm25` in-process là đủ.)
- `sentence-transformers` — **chỉ giữ lại cho fallback path**, model đa ngôn ngữ `paraphrase-multilingual-MiniLM-L12-v2`.
- MT (dịch vi→en): `transformers` + model `Helsinki-NLP/opus-mt-vi-en` (như benchmark đã dùng), hoặc gọi API dịch ngoài nếu muốn nhẹ hơn (note rõ trong code để dễ swap).
- `langdetect` hoặc kiểm tra heuristic đơn giản (regex dấu tiếng Việt) để route ngôn ngữ — không cần model nặng.
- `pydantic`, `numpy`, `pandas`
- `scikit-learn` chỉ cho evaluation (`ndcg_score`), cộng thêm tự viết MRR/P@K (không có sẵn trong sklearn).
- `pytest`

---

## 4. Cấu trúc thư mục (`ai-service/`)

```
ai-service/
├── app/
│   ├── main.py
│   ├── api/v1/matching.py          # /api/v1/ai/match, /api/v1/ai/freelancer/register
│   ├── core/config.py              # settings: MT model, BM25 params (k1, b), fallback toggle
│   ├── schemas/matching.py         # MatchRequest, MatchResponse, FreelancerProfile
│   ├── services/
│   │   ├── language_router.py      # detect vi/en, quyết định path
│   │   ├── translator.py           # MT vi→en (opus-mt-vi-en)
│   │   ├── bm25_index.py           # BM25Okapi wrapper — lõi retrieval
│   │   ├── sbert_fallback.py       # SBERT multilingual — chỉ dùng khi fallback
│   │   └── reranker.py             # skill Jaccard + rating + completion
│   └── evaluation/
│       └── evaluate.py             # NDCG@10, MRR, P@5, theo đúng metric đã benchmark
├── models/                         # cache MT model, sbert model (gitignore)
├── data/                           # jobs.csv, freelancers.csv, matching_pairs.csv (gitignore)
├── tests/
│   ├── test_bm25_index.py
│   ├── test_language_router.py
│   ├── test_reranker.py
│   └── test_matching_api.py
└── requirements.txt
```

---

## 5. Chi tiết implement

### 5.1 `app/services/language_router.py`
- Hàm `detect_language(text: str) -> Literal["vi", "en"]`.
- Heuristic đơn giản trước (kiểm tra ký tự có dấu tiếng Việt qua regex Unicode range), fallback `langdetect` nếu cần chắc chắn hơn.
- Không cần model nặng cho bước này.

### 5.2 `app/services/translator.py`
- Class `Translator` bọc `Helsinki-NLP/opus-mt-vi-en` qua `transformers.pipeline("translation", ...)`.
- Method `translate_vi_to_en(text: str) -> str`.
- Load model 1 lần (singleton/lazy), có timeout + try/except: nếu lỗi → raise exception riêng để `matching.py` biết chuyển sang fallback path (SBERT).

### 5.3 `app/services/bm25_index.py`
Class `FreelancerBM25Index` — **đây là lõi retrieval chính**:
- `build_index(freelancers: list[dict])`: tokenize text mỗi profile (title + skills + bio + specializations), build `BM25Okapi(corpus_tokens)`.
- `_create_profile_text(profile)`: giữ nguyên logic ghép field như bản gốc (skill/title lên đầu để tăng trọng số).
- `search(query_text_en: str, top_k: int) -> list[dict]`: tokenize query, `bm25.get_scores()`, lấy top-K theo `argsort`, trả kèm `bm25_score`.
- `add_one(profile: dict)`: thêm profile mới — với `rank_bm25` cần rebuild lại corpus/index (không hỗ trợ incremental add native), nên: giữ list `freelancer_data` in-memory, khi có profile mới → **rebuild toàn bộ BM25Okapi** (chấp nhận được vì rebuild nhanh với dataset vừa, note rõ TODO nếu sau này cần incremental thật thì chuyển sang Elasticsearch).
- `save()` / `load()`: pickle corpus + metadata (BM25Okapi object có thể pickle trực tiếp).

### 5.4 `app/services/sbert_fallback.py`
- Giữ gần như class `FreelancerVectorDB` (FAISS + SBERT) từ bản thiết kế gốc, nhưng đánh dấu rõ **chỉ gọi khi**:
  - `language == "vi"` **và** `translator` lỗi/không khả dụng.
- Không phải preload bắt buộc khi service khởi động nếu muốn tiết kiệm RAM — có thể lazy-load khi lần đầu cần fallback.

### 5.5 `app/services/reranker.py`
Class `MatchingReRanker` — trọng số **ưu tiên skill overlap cao hơn** so với bản gốc, vì benchmark cho thấy relevance thực tế gắn chặt với skill match:
- Default weights: `retrieval_score` (BM25 hoặc SBERT tuỳ path) 0.40, `skill_match` (Jaccard) 0.40, `rating` 0.12, `completion` 0.08.
- Giữ nguyên `_explain_match()` để show lý do cho client (skill trùng, mức độ liên quan).
- Normalize `retrieval_score`: BM25 score không bound 0-1 như cosine, cần min-max normalize trong batch kết quả trước khi cộng trọng số.

### 5.6 `app/api/v1/matching.py`
- `POST /api/v1/ai/match`:
  1. `detect_language(job_text)`.
  2. Nếu `en` → BM25 search thẳng.
  3. Nếu `vi` → thử `translator.translate_vi_to_en()` → BM25 search; nếu translator lỗi → fallback sang `sbert_fallback.search()`.
  4. Re-rank top-20 → trả top_k (mặc định 5).
  5. Response thêm field `retrieval_method: "bm25" | "bm25_translated" | "sbert_fallback"` để log/debug và để sau này đánh giá path nào được dùng nhiều.
- `POST /api/v1/ai/freelancer/register`: thêm vào cả BM25 index (rebuild) và optionally SBERT index nếu fallback service đã load.
- `GET /api/v1/ai/health`: trả `bm25_index_size`, `sbert_loaded: bool`.

### 5.7 `app/evaluation/evaluate.py`
- Implement đúng 3 metric đã dùng trong benchmark: **NDCG@10** (`sklearn.metrics.ndcg_score`), **MRR**, **P@5** (Precision@5) — viết hàm MRR/P@K thủ công vì sklearn không có sẵn.
- Cấu trúc test set giống Notion: mỗi query có `qrels` (job_id → freelancer_id → relevance grade 0/1/2 theo skill overlap).
- Script chạy được ngay khi có `data/matching_pairs.csv` (chưa cần tạo data giả — để phase sinh dữ liệu LLM sau làm).
- Nên so sánh cả 2 path (BM25 thuần vs BM25-translated) khi có đủ query tiếng Việt, để verify lại kết luận Notion trên data thật của Prova (vì benchmark gốc dùng Upwork data tổng hợp, chưa chắc đúng 100% với domain Prova).

---

## 6. Checklist thực hiện cho Claude Code

1. [ ] Setup cấu trúc thư mục mục 4 + `requirements.txt` (`rank_bm25`, `sentence-transformers`, `transformers`, `faiss-cpu`, `pydantic`, `fastapi`, `scikit-learn`, `pytest`).
2. [ ] `language_router.py` + unit test (câu tiếng Việt có dấu → "vi", câu tiếng Anh → "en").
3. [ ] `bm25_index.py` (lõi chính) + unit test: build từ vài profile giả lập, search trả đúng thứ tự theo relevance rõ ràng, `add_one` rebuild không mất data.
4. [ ] `translator.py` + test cơ bản (mock model nếu cần tránh tải model nặng trong CI).
5. [ ] `sbert_fallback.py` — port gần nguyên từ thiết kế gốc, đánh dấu rõ trong docstring "chỉ dùng khi fallback".
6. [ ] `reranker.py` với trọng số mới (mục 5.5) + unit test tính đúng final_score.
7. [ ] Schemas (`MatchRequest` thêm field ẩn `retrieval_method` trong response).
8. [ ] Router `matching.py` implement đúng flow routing ở mục 5.6 + integration test cả 3 nhánh (en, vi-translate-ok, vi-translate-fail-fallback).
9. [ ] `evaluate.py` với NDCG@10/MRR/P@5, chưa cần chạy vì chưa có data thật.
10. [ ] README ngắn: cách chạy local, cách build BM25 index lần đầu, cách test cả 2 path bằng curl (1 query EN, 1 query VI).

---

## 7. Lưu ý quan trọng

- BM25 (`rank_bm25`) không thread-safe khi rebuild đồng thời nhiều request `add_one` — cần lock đơn giản, tương tự lưu ý ở bản thiết kế gốc cho FAISS.
- SBERT model trong `sbert_fallback.py` nên **lazy-load** (không load ngay khi service start) để tiết kiệm RAM, vì đây chỉ là fallback hiếm khi dùng.
- Định kỳ persist BM25 index (pickle) ra disk để restart không mất data.
- Khi viết báo cáo/README, giữ đúng tinh thần "negative result có giá trị" từ Notion: đừng mặc định "deep model = tốt hơn", phải đo mới biết — điều này cũng nên note trong docstring của module để người đọc code sau hiểu tại sao chọn BM25 làm lõi thay vì embedding.
