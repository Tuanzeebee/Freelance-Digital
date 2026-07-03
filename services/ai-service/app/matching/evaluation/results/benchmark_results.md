# Đánh giá thực nghiệm hệ thống AI Matching — BM25 vs SBERT-ANN vs Hybrid

> **Số liệu đo thật** từ `evaluation/benchmark.py`, chạy 2026-07-03. Raw data:
> [benchmark_results.json](./benchmark_results.json). Tái lập:
> `python -m app.matching.evaluation.benchmark --corpus-size 20000 --num-queries 150 --scale 1000000`

## 1. Phương pháp (Methodology)

- **Dataset**: 20.000 hồ sơ (profile document = title + skills + description) lấy từ
  `merged_clean.csv` (114k job Upwork thật, đã làm sạch); 150 query là các job posting
  **held-out** (không nằm trong corpus), mỗi query dùng văn bản tự nhiên
  *title + description* (KHÔNG dùng danh sách skill làm query để tránh leak định nghĩa qrels).
- **Ground truth (qrels)**: chấm theo skill Jaccard giữa query job và profile —
  J ≥ 0.50 → grade 2; 0.25 ≤ J < 0.50 → grade 1 (cùng phương pháp benchmark Notion gốc).
  Trung bình 701,8 profile relevant/query. Query có < 3 relevant bị loại.
- **Hệ thống so sánh**:
  | Hệ thống | Mô tả |
  |---|---|
  | BM25 | `rank_bm25.BM25Okapi` (k1=1.5, b=0.75) — lõi retrieval production |
  | SBERT-ANN | `paraphrase-multilingual-MiniLM-L12-v2` (384-dim, L2-normalized) + FAISS HNSW (M=32, efC=100, efSearch=64) — path fallback production |
  | Hybrid (α=0.5) | Late fusion min-max normalize trên union top-50 của 2 hệ |
- **Metrics**: NDCG@10 (graded, sklearn `ndcg_score`, có tính đủ ideal-DCG cho relevant
  docs không được retrieve), MRR, P@1/P@3/P@5. Mean ± 95% CI (t-approx, n=150).
  Kiểm định **Wilcoxon signed-rank** ghép cặp trên per-query NDCG@10.
- **Môi trường**: Intel64 (16 cores), Windows 11, Python 3.11, CPU-only.
- **Lưu ý phạm vi**: đánh giá **tầng retrieval**, không gồm re-ranker — vì re-ranker dùng
  skill Jaccard trùng với định nghĩa qrels, đánh giá nó trên qrels này sẽ **circular**
  (tự chấm mình). Đây là điểm phải ghi rõ trong báo cáo.

## 2. Kết quả Accuracy (Bảng I)

| Hệ thống | NDCG@10 | MRR | P@1 | P@3 | P@5 |
|---|---|---|---|---|---|
| BM25 | 0.201 ± 0.034 | 0.467 ± 0.064 | 0.320 ± 0.075 | 0.336 ± 0.057 | 0.308 ± 0.052 |
| **SBERT-ANN** | **0.249 ± 0.037** | **0.537 ± 0.065** | **0.400 ± 0.079** | **0.387 ± 0.059** | **0.377 ± 0.053** |
| Hybrid (α=0.5) | 0.243 ± 0.036 | 0.537 ± 0.064 | 0.393 ± 0.078 | 0.362 ± 0.055 | 0.375 ± 0.052 |

**Kiểm định ý nghĩa thống kê (Bảng II)** — per-query NDCG@10, n=150:

| So sánh | Wilcoxon p | Kết luận (α=0.05) |
|---|---|---|
| BM25 vs SBERT-ANN | **p = 0.0023** | SBERT-ANN tốt hơn, có ý nghĩa thống kê |
| BM25 vs Hybrid | **p = 1.8×10⁻⁵** | Hybrid tốt hơn, có ý nghĩa thống kê |

## 3. Kết quả Latency (Bảng III) — corpus 20.000

| Thành phần | P50 (ms) | P95 (ms) | P99 (ms) |
|---|---|---|---|
| BM25 search (query = full posting) | 777.8 | 2865.4 | 3180.8 |
| SBERT encode query | 38.3 | 56.4 | 80.3 |
| SBERT ANN search (HNSW) | 0.35 | 0.56 | 1.29 |
| **SBERT pipeline tổng (encode+search)** | **≈38.7** | ≈57.0 | ≈81.6 |

## 4. Scale test — 1.000.000 vectors 384-dim (Bảng IV)

Vectors tổng hợp từ phân phối embedding thật (tile + Gaussian noise σ=0.05, re-normalize —
latency không phụ thuộc semantic). HNSW build: 333.5s. Exact search (baseline so recall):
44.0 ms/query.

| efSearch | P50 (ms) | P95 (ms) | P99 (ms) | Recall@10 |
|---|---|---|---|---|
| 32 | 0.51 | 0.78 | 1.00 | 81.6% |
| 64 | 0.78 | 1.43 | 1.60 | 92.4% |
| **128** | **1.20** | **2.01** | **2.31** | **97.5%** |

**⇒ Mục tiêu latency < 50ms @ 1M profiles: ĐẠT** — tổng pipeline dense (encode 38.3ms +
ANN 1.2ms ≈ **39.5ms P50** tại efSearch=128, recall 97.5%). Lưu ý P99 bị chặn bởi khâu
encode (~82ms) chứ không phải ANN search; nếu cần P99 < 50ms thì tối ưu encode
(ONNX/quantization) chứ không phải index.

## 5. Thảo luận — QUAN TRỌNG cho báo cáo

1. **Tái lập được benchmark gốc ở phía BM25**: NDCG@10 = 0.201, gần như trùng số Notion
   (0.210) trên cùng phương pháp qrels → củng cố độ tin cậy của pipeline đánh giá.
2. **Kết quả SBERT KHÁC benchmark gốc** (0.249 ở đây vs 0.127 ở Notion) — SBERT thắng BM25
   +23.8% relative NDCG@10 trong setup này. Giải thích khả dĩ (nên viết vào báo cáo):
   - **Kiểu query khác**: đây dùng full job posting (title + description, văn bản dài) làm
     query — bài toán gần *document-to-document similarity*, thế mạnh của paraphrase model;
     Notion dùng query tổng hợp ngắn dạng keyword — thế mạnh của BM25.
   - **Model khác**: `paraphrase-multilingual-MiniLM-L12-v2` (fallback của FDASmart) vs
     `multi-qa-MiniLM-L6-cos-v1` (Notion) — paraphrase-* được train cho symmetric
     similarity, hợp bài doc-doc hơn multi-qa (asymmetric QA).
   - Corpus 20k vs 105k; qrels dày (701 relevant/query).
   - BM25 với query dài bị **pha loãng** bởi token không mang nghĩa skill.
3. **Không mâu thuẫn quyết định kiến trúc**: BM25 vẫn là lõi (mục 1 spec) vì (a) query
   production thường ngắn hơn full posting; (b) kết luận Notion đo trên corpus lớn hơn 5×;
   (c) BM25 zero-cost khi thêm freelancer, không cần GPU. Nhưng kết quả này cho thấy
   **hướng tinh chỉnh có căn cứ**: khi query là mô tả job dài, dense retrieval đáng được
   cân nhắc lại — đúng tinh thần "giới hạn cần biết" trong spec mục 1 (qrels skill-overlap
   đo thiếu lợi thế ngữ nghĩa của SBERT; ở đây khi query giàu ngữ cảnh, lợi thế đó lộ ra).
4. **Phát hiện hiệu năng**: `rank_bm25` chậm bất ngờ với query dài (P50 778ms @ 20k docs —
   cost tỉ lệ với số token query, vòng lặp Python). Hướng xử lý nếu cần: dedupe token
   query, truncate, hoặc chuyển Elasticsearch khi scale (đã note trong spec 5.3).
5. **Giới hạn (Limitations)**: relevance định nghĩa bằng skill-overlap (proxy, không phải
   human judgment); corpus & query cùng nguồn Upwork (domain shift với data FDASmart thật);
   chưa đánh giá query tiếng Việt end-to-end (chờ test set VI); recall ANN đo trên vectors
   tổng hợp.

## 6. LaTeX table (IEEE) — paste thẳng vào paper

```latex
\begin{table}[htbp]
\caption{Retrieval Quality on 20{,}000 Real Freelancer Profiles (150 held-out queries; mean $\pm$ 95\% CI)}
\begin{center}
\begin{tabular}{lccccc}
\hline
\textbf{System} & \textbf{NDCG@10} & \textbf{MRR} & \textbf{P@1} & \textbf{P@3} & \textbf{P@5} \\
\hline
BM25 & 0.201$\pm$.034 & 0.467$\pm$.064 & 0.320 & 0.336 & 0.308 \\
SBERT--ANN & \textbf{0.249$\pm$.037} & \textbf{0.537$\pm$.065} & \textbf{0.400} & \textbf{0.387} & \textbf{0.377} \\
Hybrid ($\alpha{=}0.5$) & 0.243$\pm$.036 & 0.537$\pm$.064 & 0.393 & 0.362 & 0.375 \\
\hline
\multicolumn{6}{l}{Wilcoxon signed-rank (NDCG@10): BM25 vs SBERT--ANN $p{=}0.0023$;} \\
\multicolumn{6}{l}{BM25 vs Hybrid $p{=}1.8{\times}10^{-5}$. $n{=}150$ queries.} \\
\hline
\end{tabular}
\end{center}
\end{table}

\begin{table}[htbp]
\caption{ANN Search Latency at 1M Vectors (FAISS HNSW, $M{=}32$, 384-dim, CPU)}
\begin{center}
\begin{tabular}{lcccc}
\hline
\textbf{efSearch} & \textbf{P50 (ms)} & \textbf{P95} & \textbf{P99} & \textbf{Recall@10} \\
\hline
32 & 0.51 & 0.78 & 1.00 & 0.816 \\
64 & 0.78 & 1.43 & 1.60 & 0.924 \\
128 & 1.20 & 2.01 & 2.31 & 0.975 \\
\hline
\multicolumn{5}{l}{Exact (brute-force) baseline: 44.0 ms/query. End-to-end dense} \\
\multicolumn{5}{l}{pipeline incl.\ query encoding: $\approx$39.5 ms P50 $<$ 50 ms target.} \\
\hline
\end{tabular}
\end{center}
\end{table}
```
