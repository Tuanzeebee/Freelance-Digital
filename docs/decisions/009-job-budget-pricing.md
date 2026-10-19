# ADR-009 — Ngân sách gợi ý cho job (wizard đăng job bước 3–4)

- **Trạng thái:** Chấp nhận (user chọn phương án 15/10/2026). **J1, J2, J5, J6, J7 bị thay bởi [ADR-013](013-job-budget-vn-rates-effort.md)** (19/10/2026): ngân sách = đơn giá ngày công VN × khối lượng, bỏ nguồn Upwork.
- **Thay thế:** ADR-008 D5 (ba mức giá "demo" tính từ chính ngân sách client nhập). Các mức demo chỉ còn là đường lùi khi ai-service không trả lời.
- **Liên quan:** [ADR-008](008-job-posting.md), Module 2 AI Pricing (`services/ai-service/app/pricing/README.md`).

## Bối cảnh

Client muốn AI gợi ý giá trước, dựa trên những gì họ đã nhập (danh mục, cấp độ, thời hạn), rồi tự chỉnh theo ý mình. Module 2 định giá **asset** từ giá gig Fiverr và không dùng được cho job: với các job demo, P50 chỉ khoảng 1,1–3,6 triệu, trong khi client đặt 15–50 triệu; độ tin cậy `low`, nguồn `baseline`.

## Quyết định

| # | Quyết định |
|---|---|
| J1 | **Nhãn là ngân sách FIXED mà client thật đã đăng trên Upwork**, lấy từ bộ hashiromer: 2023 (3 file, có nhãn danh mục của Upwork) và 2025 (1 file, danh mục suy ra từ skills và title). Không dùng giá gig. |
| J2 | **Mô hình là bảng quantile phân tầng** global → category → category×level → category×level×duration, mỗi nhóm cần ≥ 30 job. Tra cứu đi từ nhóm mịn nhất có đủ dữ liệu rồi lùi dần, không có hệ số tự đặt. |
| J3 | **Gate định sẵn trước khi xem số:** train 2023, test 2025 (ngoài thời gian). Một nhóm mịn hơn chỉ được serve khi MedAE trên holdout tốt hơn median theo category ít nhất 10%. Bảng serve được fit lại trên toàn bộ dữ liệu. |
| J4 | **Blockchain** chỉ có khoảng 17 job nên tính giá theo nhóm Lập trình. API trả `notes: ["blockchain_uses_programming"]`, UI nói rõ điều này. |
| J5 | **Artifact** `app/pricing/job_budget_quantiles.json` (khoảng 6 KB) được commit cùng code, để API chạy được mà không cần dữ liệu thô (gitignored). Build lại bằng `python -m app.pricing.src.job_budget.build`. |
| J6 | **API** `POST /api/v1/pricing/job-budget {category, level?, duration_days?}` trả `{p25, p50, p75 (VND, làm tròn 100.000, kẹp trong 100.000–2.000.000.000), basis, sample_size, confidence (medium/low), source, exchange_rate, notes}`. Gateway: `RequireAuth` + 30 lượt/phút/account (cùng limiter với matching). `/pricing/suggest-price` vẫn đóng ngoài gateway. |
| J7 | **UI:** <br>• Bước 3 điền sẵn ngân sách **chỉ vào ô còn trống**, mỗi gợi ý và mỗi kiểu giá chỉ điền một lần: khoảng giá = P25–P75, giá cố định = P50. <br>• Bước 3 có card "AI đề xuất" ghi rõ nguồn và số job, kèm nút "Dùng lại giá AI". <br>• Bước 4 dùng ba mức từ quantile, slider và nút áp dụng giữ như cũ. Giá cố định: P25 / P50 / P75. Khoảng giá: [P25, P50] / [P25, P75] / [P50, P75]. <br>• Không có dữ liệu (ai-service tắt hoặc bị 429) thì bước 4 quay về mức demo cũ, vẫn có nhãn "demo". |

## Kết quả gate (holdout 2025, n = 1.318; train 2023 n = 4.872; giới hạn trên $10.000 = p99 của train)

| Nhóm | MedAE | MAE | RMSE | R² (log) | Spearman | Phủ [P25, P75] |
|---|---|---|---|---|---|---|
| category | **2,34 tr** | 11,48 tr | 30,71 tr | −0,06 | 0,06 | 52,9% |
| category×level | 2,45 tr (−4,5%) | 11,40 tr | 30,52 tr | −0,03 | 0,15 | 51,5% |
| category×level×duration | 2,60 tr (−11,1%) | 10,93 tr | 29,39 tr | 0,13 | 0,38 | 49,5% |

**Serve: category.** Nhóm mịn xếp hạng tốt hơn rõ (Spearman 0,38 so với 0,06), MAE và RMSE cũng thấp hơn. Nhưng MedAE, metric quyết định đã chốt trước, lại tệ hơn, nên theo J3 chưa được serve. Hệ quả là cấp độ và thời hạn hiện **chưa làm đổi con số gợi ý**. Client vẫn gửi đủ ba tham số, nên khi build lại mà nhóm mịn qua gate thì UI không phải sửa gì.

Khoảng [P25, P75] phủ khoảng 53% job thật năm 2025, sát mức danh nghĩa 50%, tức khoảng gợi ý là trung thực. R² (log) theo category âm: median theo danh mục không đoán được từng job cụ thể. Con số chỉ nên đọc là "mặt bằng thường gặp", không phải dự đoán.

Giá đang serve (fit trên 6.190 job, 1 USD = 26.000 ₫):

| Danh mục | P25 | P50 | P75 | n | Độ tin cậy |
|---|---|---|---|---|---|
| design | 500.000 | 1.300.000 | 5.200.000 | 1.913 | medium |
| programming (và blockchain) | 1.000.000 | 2.600.000 | 13.000.000 | 2.136 | medium |
| writing | 600.000 | 2.600.000 | 7.000.000 | 880 | medium |
| marketing | 900.000 | 3.000.000 | 13.000.000 | 1.157 | medium |
| music | 600.000 | 1.600.000 | 6.500.000 | 89 | low |

## Giới hạn

- Đây là thị trường quốc tế (Upwork, USD) chứ không phải thị trường Việt Nam. Job fixed-price trên Upwork thường là việc nhỏ, nên mặt bằng thấp hơn ngân sách các job demo (15–50 tr). UI nói rõ điều này, và client luôn là người quyết định.
- Danh mục của dữ liệu 2025 suy ra từ từ khoá nên có nhiễu. Nhiễu này ảnh hưởng mọi nhóm như nhau, vì cùng một tập test.
- Tỷ giá cố định `config.USD_TO_VND` (ngày `EXCHANGE_RATE_DATE`), dùng chung với Module 2.

## Việc mở

- Khi Prova có đủ job thật (ví dụ ≥ 30 job mỗi danh mục), build bảng từ job của Prova với cùng gate, rồi thay nguồn Upwork.
- Thử lại nhóm mịn với một biến đổi tốt hơn (ví dụ log-median), vẫn giữ gate MedAE ≥ 10%. Không đổi metric sau khi đã thấy số.
