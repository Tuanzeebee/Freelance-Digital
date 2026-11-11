# ADR-042 — Matching: SBERT đa ngôn ngữ là đường chính cho query tiếng Việt

- **Trạng thái:** Accepted (11/11/2026). Code merge vào `main` qua PR #84; model SBERT vào image từ `ai-artifacts-v3` (mục Triển khai).
- **Người quyết định:** Tuan (owner, PO); đề xuất bởi Claude Code.
- **Bằng chứng:** [`services/ai-service/app/matching/evaluation/nckh_matching_eval.ipynb`](../../services/ai-service/app/matching/evaluation/nckh_matching_eval.ipynb) (đã chạy, có output).
- **Thay một phần:** `services/ai-service/app/matching/AI_MATCHING_MODULE.md` mục 1, phần định tuyến tiếng Việt. Phần tiếng Anh (BM25 + re-rank) giữ nguyên.

## Bối cảnh

Spec matching chọn luồng `tiếng Việt → dịch vi→en (opus-mt) → BM25`, với SBERT đa ngôn ngữ chỉ là fallback, dựa trên benchmark Notion cũ: "dịch rồi BM25 thắng SBERT đa ngôn ngữ +35%". Con số này chưa từng được đo lại trên code Prova. Ngày 11/11/2026, notebook đánh giá đo lại trên corpus 20.000 hồ sơ (tin Upwork làm proxy), với hai bộ query tiếng Việt:

| Bộ query | BM25 trên tiếng Việt (không dịch) | dịch vi→en → BM25 (luồng cũ) | SBERT đa ngôn ngữ | Wilcoxon (SBERT vs luồng cũ) |
|---|---|---|---|---|
| 150 query dịch máy en→vi | 0.018 | 0.093 | **0.150** | p = 0.0002 |
| 30 tin viết tay (lẫn thuật ngữ tiếng Anh) | 0.007 | 0.277 | **0.358** | p = 0.053 |

(NDCG@10; ground truth theo skill Jaccard như benchmark gốc; query tiếng Anh gốc đạt 0.200 và 0.313.)

Thêm ba phát hiện:

1. opus-mt bỏ rơi câu đầu/cuối khi dịch cả đoạn (bản dịch chỉ dài ~72% so với bản gốc). Dịch từng câu giữ được nhiều nội dung hơn nhưng không cải thiện xếp hạng (p = 0.50 và 0.88).
2. Bộ nhận diện ngôn ngữ chỉ dựa vào dấu, nên tiếng Việt gõ không dấu bị nhận là tiếng Anh 100% → đi thẳng BM25 → sụp như cột "BM25 trên tiếng Việt".
3. Trong production, index SBERT **không bao giờ được dựng**: `search()` trả rỗng khi chưa load và không có chỗ nào gọi `build_index`. Đường fallback cũ thực tế trả về 0 kết quả.

Độ trễ: dịch vi→en mất ~1,2 s P50 (P99 chạm timeout 10 s), còn SBERT encode ~28 ms + ANN ~0,3 ms.

## Quyết định

1. **Query tiếng Việt (có hoặc không dấu) đi SBERT đa ngôn ngữ trước** (`retrieval_method = "sbert"`), rồi qua re-rank như cũ.
2. SBERT không nạp được (thiếu model, lỗi thư viện) → **dịch vi→en → BM25** (`bm25_translated`). Dịch cũng lỗi → **BM25 trên câu gốc** (`bm25`): tin tiếng Việt vẫn giữ thuật ngữ tiếng Anh ("React", "SEO") nên vẫn khớp được một phần, thay vì trả rỗng.
3. Index SBERT được dựng từ chính hồ sơ của index BM25 (nguồn sự thật) ở query tiếng Việt đầu tiên, hoặc lúc khởi động khi `SBERT_WARMUP=1` (production, k8s). Sau đó cập nhật theo `profile.match_card` và `/freelancer/register` như trước.
4. **Nhận diện tiếng Việt không dấu:** câu không có dấu nhưng có ≥ 2 từ và ≥ 25% số từ là âm tiết tiếng Việt thường gặp → `vi`. Đo được: 97,2% câu tiếng Việt không dấu nhận đúng, 0/36.447 tiêu đề/mô tả tiếng Anh thật nhận nhầm. Lợi ích xếp hạng còn nhỏ vì SBERT cũng yếu với tiếng Việt không dấu: NDCG@10 0.015 → 0.041 (bộ dịch máy, p = 0.0003) và 0.188 → 0.197 (bộ viết tay, không có ý nghĩa thống kê). Không có rủi ro cho tiếng Anh; khôi phục dấu trước khi encode là hướng tiếp theo.
5. `retrieval_method` đổi giá trị: `bm25` | `sbert` | `bm25_translated` (bỏ `sbert_fallback`). Web chỉ đọc nó như chuỗi; không consumer nào rẽ nhánh theo giá trị.
6. **Không đổi trong ADR này:** đường tiếng Anh; `/matching/score` (tiếng Việt vẫn dịch → BM25 để tính điểm phù hợp); trọng số re-rank.

## Hệ quả

- Chất lượng tiếng Việt có dấu tăng (NDCG@10 +0.057 và +0.081 trên hai bộ), độ trễ tiếng Việt giảm từ ~1,2 s xuống ~30 ms khi SBERT đã nạp.
- RAM ai-service tăng ~0,5 GB khi giữ cả SBERT (warm) và opus-mt (warm, làm fallback); ai-service đo được 1,74 GB, `mem_limit` 3 GB vẫn đủ. Nếu thiếu RAM: tắt `TRANSLATOR_WARMUP` để opus-mt chỉ nạp khi SBERT hỏng.
- Mỗi `profile.match_card` khiến index SBERT encode lại toàn bộ hồ sơ (FAISS không xóa rẻ). Ổn ở quy mô nền tảng hiện tại; khi hồ sơ tăng nhiều thì chuyển sang index có xóa theo id.

## Triển khai

- Code: `app/matching/{router.py,schemas.py}`, `services/{language_router.py,sbert_fallback.py}`, `main.py` (`SBERT_WARMUP`); compose, compose prod và k8s đặt `SBERT_WARMUP=1` cho production.
- Model trong image: `scripts/ai-artifacts.sh` đã pin `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2@e8f8c21` (9 file, sha256, đã kiểm bằng `hf_get`). Dockerfile đặt `SBERT_MODEL_DIR=/opt/ai-artifacts/matching/sbert-multilingual`.
- **Phát hành:** `ai-artifacts-v3` (11/11/2026, `scripts/ai-artifacts.sh pack ai-artifacts-v3 && publish`) mang model SBERT; `artifacts.lock` trỏ v3. Image build từ bundle cũ hơn (v2) không có model: khi đó service tự tải bản Hugging Face (`model_source()` chỉ dùng thư mục bundle khi có `modules.json`), không tải được thì rơi về dịch vi→en như luồng cũ, không lỗi.

## Giới hạn của bằng chứng

Hồ sơ là tin tuyển dụng Upwork làm proxy; ground truth là skill Jaccard, không phải người chấm; corpus nghiêng về marketing/design; bộ viết tay chỉ 30 query (p = 0.053, chưa có ý nghĩa thống kê). Cần đo lại trên tin đăng và hồ sơ thật của Prova khi có dữ liệu.
