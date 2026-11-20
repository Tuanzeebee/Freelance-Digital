# AI Matching — BM25 (tiếng Anh) + SBERT đa ngôn ngữ (tiếng Việt, ADR-042)

> Chi tiết spec & căn cứ benchmark: [AI_MATCHING_MODULE.md](./AI_MATCHING_MODULE.md).
> **Negative result có giá trị**: thiết kế gốc đề xuất SBERT dense retrieval làm lõi,
> nhưng benchmark thật (105k job Upwork, qrels theo skill-overlap) đo được BM25 thắng
> SBERT (NDCG@10 **0.210 vs 0.127**). Đừng mặc định "deep model = tốt hơn" — phải đo.
> Lần đo lại 03/07/2026 (20k profile, query là cả job posting dài, model
> `paraphrase-multilingual-MiniLM-L12-v2`) cho kết quả **ngược lại**: SBERT-ANN 0.249 vs
> BM25 0.201 (Wilcoxon p = 0.0023). Hai lần đo khác kiểu query, model và cỡ corpus — vì sao
> vẫn giữ BM25 làm lõi và giới hạn của cả hai: [benchmark_results.md](./evaluation/results/benchmark_results.md) mục 5.
>
> **ADR-042 (11/11/2026):** câu "dịch vi→en rồi BM25 thắng SBERT đa ngôn ngữ +35%" của spec
> **không tái lập được** trên code này. Trên tiếng Việt, SBERT thắng: 0.150 vs 0.093 với 150
> query dịch máy (p = 0.0002) và 0.358 vs 0.277 với 30 tin viết tay. SBERT còn nhanh hơn
> (~30 ms so với ~1,2 s cho bước dịch). Vì vậy tiếng Việt giờ đi SBERT trước. Bằng chứng:
> [nckh_matching_eval.ipynb](./evaluation/nckh_matching_eval.ipynb).

## Flow

```
Query EN                → BM25 ───────────────────┐
Query VI (có/không dấu) → SBERT đa ngôn ngữ ──────┼→ Re-rank (skill Jaccard 0.40 +
   └ SBERT không nạp được → MT vi→en → BM25 ──────┤   retrieval 0.40 + rating 0.12 +
      └ MT cũng lỗi → BM25 trên câu gốc ──────────┘   completion 0.08) → top-5 + lý do
```

Response luôn kèm `retrieval_method`: `bm25` | `sbert` | `bm25_translated`.
Index SBERT được dựng từ hồ sơ của index BM25 ở query tiếng Việt đầu tiên (hoặc lúc khởi
động nếu `SBERT_WARMUP=1`, như production), sau đó cập nhật theo `profile.match_card`.
`/score` vẫn dùng dịch vi→en → BM25 cho tiếng Việt (chưa đổi trong ADR-042).

## Chạy local

```bash
cd services/ai-service
pip install -r requirements.txt
# Path VI cần thêm (nặng, chỉ cài khi cần): transformers / sentence-transformers /
# faiss-cpu — xem block comment trong requirements.txt.
uvicorn main:app --reload --port 8084
```

## Build BM25 index lần đầu

Index đọc từ pickle lúc service start (`BM25_INDEX_PATH`, mặc định
`models/bm25_index.pkl`). Build offline bằng script:

```bash
# từ services/ai-service/
python scripts/build_index.py                # mặc định: data/freelancers.csv
# chưa có freelancers.csv thật? dùng data job làm profile tạm:
python scripts/build_index.py --source app/matching/data/merged_clean.csv --limit 20000
```

### Index live từ event `profile.match_card`

Khi có `RABBITMQ_URL`, ai-service consume `profile.match_card` (user-service) và **ghi lại
index vào `BM25_INDEX_PATH` sau mỗi card** (upsert/remove). Nếu không đặt `BM25_INDEX_PATH`,
file mặc định `models/bm25_index.pkl` (index Upwork dùng cho benchmark offline) sẽ bị ghi đè.
Chạy local với `RABBITMQ_URL` thì luôn đặt `BM25_INDEX_PATH` riêng (docker-compose dùng
`/data/matching/bm25_platform.pkl` trên volume `matching-data`; index production bắt đầu rỗng).
Dựng lại từ DB: `make matching-backfill`.

## Test 2 path bằng curl

Query EN (path `bm25`):

```bash
curl -X POST http://localhost:8084/api/v1/matching/match \
  -H 'Content-Type: application/json' \
  -d '{"title": "React developer for e-commerce dashboard",
       "required_skills": ["react", "typescript"], "top_k": 5}'
```

Query VI (path `sbert`; nếu SBERT không nạp được thì tự chuyển `bm25_translated` —
xem field `retrieval_method` trong response):

```bash
curl -X POST http://localhost:8084/api/v1/matching/match \
  -H 'Content-Type: application/json' \
  -d '{"title": "Cần lập trình viên React cho dashboard thương mại điện tử",
       "required_skills": ["react"], "top_k": 5}'
```

Đăng ký freelancer mới (rebuild BM25 index — muc 5.3):

```bash
curl -X POST http://localhost:8084/api/v1/matching/freelancer/register \
  -H 'Content-Type: application/json' \
  -d '{"id": "fl-001", "title": "Solidity Auditor",
       "skills": ["solidity", "security"], "rating": 4.8, "completion_rate": 0.97}'
```

Health của riêng module: `GET /api/v1/matching/health` → `{bm25_index_size, sbert_loaded}`.

Chấm điểm cho một danh sách freelancer cho sẵn (Đợt 1, trang ứng viên; tối đa 50 id):

```bash
curl -X POST http://localhost:8084/api/v1/matching/score   -H 'Content-Type: application/json'   -d '{"title": "React developer for e-commerce dashboard", "required_skills": ["react"],
       "freelancer_ids": ["<account id>", "<account id>"]}'
```

- **Trọng số:** dùng chung với `/match`.
- **Phần nội dung:** điểm BM25 của người đó chia cho **điểm BM25 cao nhất của câu truy vấn trên toàn chỉ mục**, không chuẩn hoá min–max trong nhóm. Nhờ vậy một ứng viên đứng một mình không mặc nhiên được 100%. Không chung từ nào với job thì phần này bằng 0.
- **Khi dịch vi→en lỗi:** trả `retrieval_method = "skills_only"`; chỉ còn tính kỹ năng và đánh giá.
- **Freelancer chưa có match card:** trả `indexed: false`, `score: null`.
- **Thứ tự:** kết quả giữ đúng thứ tự id trong request.
- **Qua gateway:** `POST /api/v1/matching/score`, cần đăng nhập, mỗi tài khoản 30 lần/phút.

## Test & evaluate

```bash
pytest -q                                   # từ services/ai-service/
python -m app.matching.evaluation.evaluate  # cần data/matching_pairs.csv (phase sau)

# Benchmark khoa học (BM25 vs SBERT-ANN vs Hybrid): NDCG@10/MRR/P@K + Wilcoxon
# + latency + scale test 1M vectors. Kết quả đo thật cho báo cáo:
python -m app.matching.evaluation.benchmark --corpus-size 20000 --num-queries 150
```

Kết quả benchmark gần nhất (số đo thật, kèm bảng LaTeX/IEEE):
[evaluation/results/benchmark_results.md](./evaluation/results/benchmark_results.md).
SBERT fallback dùng FAISS **HNSW ANN** khi corpus > 10k docs — đo được ~1.2ms P50 @ 1M
vectors (recall@10 97.5%), tổng pipeline dense ≈ 39.5ms < 50ms target.

## Cache (ADR-057)

`router.py` keeps two in-process caches (`services/result_cache.py`, stdlib only):
`/match` responses for 10 minutes (keyed by job text, skills and `top_k`, emptied on every
index write) and vi→en translations for a day (used by `/match` and `/score`). Translation
errors are not cached. The cache is per process: one uvicorn process today.
