# Tóm tắt đánh giá AI — Prova

Người viết: Phan Quang Trung (AI Engineer / QA) · Nhóm C2SE.04

| Mô-đun | Cách làm đang chạy | Kết quả đo |
|---|---|---|
| Similarity (trùng mã nguồn) | tree-sitter + winnowing | F1 = 0,818 (95% CI 0,771–0,859) trên tập test; Precision = 0,973 ở ngưỡng chặt 0,8 |
| Chống làm rối mã | như trên | Prova phát hiện 100%; baseline 5-gram thô tụt còn 8% |
| Matching | BM25 cho query tiếng Anh; SBERT đa ngôn ngữ cho tiếng Việt; dịch vi→en → BM25 là fallback | Độ trễ query tiếng Anh 0,6–0,8 s, chưa đạt mục tiêu 500 ms |
| Pricing | Median theo subcategory | XGBoost đã benchmark nhưng không thắng baseline nên không đưa vào chạy |

Điểm xếp hạng matching: 40% nội dung + 40% kỹ năng + 12% rating + 8% tỉ lệ hoàn thành.

## Việc còn mở
- Giảm độ trễ matching tiếng Anh xuống dưới 500 ms.
- Chưa có ưu tiên riêng cho freelancer mới.

Quyết định liên quan: `docs/decisions/042-matching-vietnamese-sbert-primary.md`.
