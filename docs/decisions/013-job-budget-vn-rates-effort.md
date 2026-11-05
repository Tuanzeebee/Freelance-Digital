# ADR-013 — Ngân sách gợi ý = đơn giá ngày công VN × khối lượng (wizard đăng job, bước 3–4)

- **Trạng thái:** Proposed (19/10/2026). Chờ owner duyệt bảng đơn giá, các ruling D5 và D9, và quyết định bỏ ước lượng thời hạn.
- **Thay thế:** [ADR-009](009-job-budget-pricing.md) J1, J2, J5, J6, J7. Nguồn Upwork không còn được dùng.
- **Spec và gate (commit trước khi có số):** [S1 design](../superpowers/specs/2026-10-19-s1-ngan-sach-thoi-gian-design.md), commit `e0e8457`.
- **Yêu cầu gốc:** mục 4 và 5 của [backlog 18/10](../backlog/2026-10-18-luong-a-p0-followups.md).

## Bối cảnh

Reviewer nhận xét rằng khoảng gợi ý 500.000–5.200.000 (thiết kế) là không hợp lý, còn kiểu 4.000.000–5.200.000 thì hợp lý. Ngày 19/10 đã probe trên dữ liệu Upwork và thấy độ rộng này nằm sẵn trong dữ liệu:
- P25–P75 theo danh mục chênh nhau khoảng 11 lần.
- Nhóm mịn nhất vẫn chênh khoảng 9 lần.
- Ngay cả các hợp đồng có title giống hệt nhau cũng chênh từ 4 đến 12 lần.

Vì vậy không có cách nào dựa trên dữ liệu Upwork mà vừa thu hẹp được khoảng, vừa giữ trung thực.

## Quyết định

| # | Quyết định |
|---|---|
| D1 | **Ngân sách = đơn giá ngày công VN (danh mục × cấp độ) × số ngày công.** Khoảng giá là đơn giá thấp và cao nhân với cùng một số ngày công. |
| D2 | Bước 3 có ô **"Khối lượng ước tính (ngày công)"**. AI điền P50 một lần khi ô còn trống. Ngân sách do AI điền sẽ đổi theo ngày công cho đến khi client tự gõ ngân sách. |
| D3 | **Đơn giá ngày = lương tháng ÷ 22 × 1,215.** Hệ số 1,215 là 21,5% bảo hiểm mà người thuê phải đóng (BHXH 17,5%, BHYT 3%, BHTN 1%). |
| D4 | ~~Ngày công **chỉ tồn tại trong wizard** và bản nháp local. Không lưu vào job, không đổi job-service.~~ **Sửa 04/11/2026 (owner yêu cầu):** ngày công lưu vào cột `job.jobs.effort_days` (migration 0015, tuỳ chọn, 1–365) để khi sửa job, ô hiện lại số client đã nhập thay vì P50 của AI. Không theo dõi trong lịch sử sửa job, không bắt ứng viên xác nhận lại. |
| D5 | Mọi ô đơn giá lấy từ **một nguồn duy nhất**: TopCV, *Báo cáo thị trường tuyển dụng 2025–2026*, khoảng 300.000 tin tuyển dụng tính đến 08/10/2025, lấy trung vị thấp và trung vị cao. Ô nào thiếu số thì mượn hàng TopCV gần nhất và ghi rõ trong ô. Dữ liệu nằm ở `app/pricing/vn_day_rates.json`. |
| D6 | Route `POST /api/v1/pricing/job-budget` và gateway (`RequireAuth` + 30 lượt/phút) giữ nguyên. Request mới là `{category, level?, title?, skills?, effort_days?}`; field cũ `duration_days` bị bỏ qua. Chỉ gửi title và skills, vì đây là dữ liệu công khai kể cả với job NDA. Không gửi mô tả. |
| D7 | Khối lượng tính bằng giờ của **hợp đồng hourly đã kết thúc** trong `Freelance Contracts` (asaniczka), sau đó đổi ra ngày công = giờ ÷ 8. Bảng phân tầng là global → category → category × loại dịch vụ, mỗi nhóm cần ít nhất 30 hợp đồng. Dữ liệu nằm ở `app/pricing/job_estimate_tables.json`. |
| D8 | **Không serve ước lượng thời hạn theo ngày lịch** (xem phần Kết quả). Dưới ô "Thời hạn" chỉ có một dòng: "làm toàn thời gian cần khoảng N ngày làm việc". Nếu thời hạn ngắn hơn số ngày công thì dòng này chuyển thành cảnh báo. |
| D9 | Danh mục âm nhạc dùng đơn giá thiết kế, kèm note `music_uses_design_rates`. Thiết kế > 5 năm mượn UI/UX Design. Blockchain > 5 năm mượn Software Engineer. Writing từ 3 năm trở lên mượn bảng cấp bậc ngành Marketing. |

## Bảng đơn giá ngày (VND, sau công thức D3)

| Danh mục | beginner (1–3 năm) | intermediate (3–5 năm) | expert (> 5 năm) |
|---|---|---|---|
| design | 562.000–937.000 | 679.000–1.132.000 | 1.160.000–2.016.000 ¹ |
| programming | 698.000–1.292.000 | 872.000–1.406.000 | 1.160.000–2.016.000 |
| blockchain | 698.000–1.292.000 | 966.000–1.551.000 | 1.160.000–2.016.000 ¹ |
| writing | 629.000–959.000 | 587.000–1.075.000 ¹ | 829.000–1.436.000 ¹ |
| marketing | 415.000–761.000 | 587.000–1.075.000 | 829.000–1.436.000 |
| music | = design ¹ | = design ¹ | = design ¹ |

¹ Ô mượn số từ hàng khác (D9). Lương tháng gốc và đường dẫn tới nguồn có trong `vn_day_rates.json`.

**Ví dụ:** thiết kế, beginner, 8 ngày công cho ra **4.500.000–7.500.000**, tức chênh khoảng 1,7 lần (trước đây là 10 lần). Ở mọi ô, cao/thấp nằm trong khoảng 1,5–1,9 lần.

## Kết quả gate (holdout là hợp đồng bắt đầu trong năm 2024, n = 17.781; train là trước 2024, n = 121.925; cắt trên ở p99 = 1.601 giờ)

Khối lượng (giờ):

| Nhóm | MedAE | MAE | Phủ [P25, P75] | Cải thiện MedAE so với category |
|---|---|---|---|---|
| **category** (serve) | 12,17 giờ | 27,04 | 56,3% | – |
| category × loại dịch vụ | 11,67 giờ | 26,94 | 56,0% | 4,1% (dưới ngưỡng 10%) |

**Serve: category.** Theo dịch vụ thì số giờ khác nhau rõ: logo trung vị 6 giờ, UI/UX 23 giờ, mobile app 36 giờ, SEO 34 giờ. Nhưng MedAE chỉ tốt hơn 4,1% nên chưa đạt gate. Hệ quả là P50 ngày công hiện chỉ phụ thuộc vào danh mục: thiết kế và viết lách khoảng 1 ngày, lập trình và marketing khoảng 2 ngày. Đây là mặt bằng của hợp đồng hourly quốc tế, thường là việc nhỏ. Client luôn sửa được số này.

Thời hạn theo ngày lịch (đã được gate trong spec và build ở commit `dba95b8`):
- Theo dải khối lượng, MedAE là 32 ngày, so với 74 ngày của global, tức tốt hơn 56,8%. Theo cách tính thì đạt gate.
- Nhưng **nhãn của nó sai nghĩa**. `end_date − start_date` của hợp đồng hourly là lúc hợp đồng được *đóng*, không phải lúc việc *xong*. Ngay cả hợp đồng ≤ 1 ngày công cũng có trung vị 24 ngày lịch, P75 là 127 ngày; 8 ngày công thì trung vị 124 ngày.
- Đưa con số đó cho client như "thời gian hoàn thành" sẽ gây hiểu lầm, nên đã gỡ khỏi bảng serve và UI (commit `80ed1cd`). Đây là quyết định về tính hợp lệ của nhãn, không phải đổi metric sau khi đã thấy số.

## Giới hạn

- **Lương TopCV** lấy từ tin tuyển dụng, tức là mức nhà tuyển dụng đưa ra, chưa phải lương thực trả. Đây là lương của nhân viên, quy đổi sang chi phí của người thuê. Freelancer có thể chào giá khác.
- **Khối lượng** lấy từ hợp đồng freelance quốc tế (USD, phần lớn là việc nhỏ) chứ không phải job Việt Nam. Một số danh mục suy ra từ title nên có nhiễu.
- **Hệ số 22 ngày và 1,215** là giả định quy đổi đã ghi rõ (D3), không phải số đo.

## Việc mở

- **Khối lượng theo loại dịch vụ:** cần một **model text đã train** (title + skills → giờ). Code đã có ở Module 2 (`app/pricing/src/models/effort_model.py`, TF-IDF + Ridge trên log giờ). Vẫn phải qua cùng gate MedAE ≥ 10% so với category; không đổi metric.
- **Thời gian hoàn thành theo ngày lịch** cần một nhãn mới là *thời điểm bàn giao thật*. Bộ dữ liệu hiện có không có nhãn này. Nguồn hợp lý nhất là dữ liệu của chính Prova: job publish → hợp đồng → milestone nghiệm thu. Khi đủ khoảng ≥ 30 job mỗi danh mục thì build bảng hoặc model với gate định sẵn như trên.
- **Cập nhật đơn giá** khi TopCV ra báo cáo mới. Chỉ sửa `vn_day_rates.json`; test `validate_rates` sẽ bắt ô thiếu và điểm giữa giảm theo cấp độ.
