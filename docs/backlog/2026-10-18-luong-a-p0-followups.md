# Luồng A — yêu cầu bổ sung sau P0

- **Ngày ghi:** 18/10/2026
- **Bối cảnh:** P0 (job bảo mật, NDA, log truy cập) đã code xong trên nhánh `feature/luong-a-p0`; nhánh chưa push, chưa merge. Xem [ADR-012](../decisions/012-job-confidentiality.md) và [HANDOVER job-service](../../services/job-service/HANDOVER.md).
- **Trạng thái:** mới ghi lại, chưa nghiên cứu và chưa code. Lượt sau cần chốt thứ tự ưu tiên trước khi làm.

## 1. NDA linh hoạt hơn

Ở bước chọn hiển thị "Bảo mật (NDA)", client có ba cách:
- **Tự nhập** điều khoản.
- **Upload file NDA của mình.** Client xem trước được, sau đó freelancer cũng xem được.
- **Chọn mẫu chuẩn theo ngành** qua combobox, ví dụ Software Development, Game Development, UI/UX Design. Chọn xong xem trước được, không phải nhập tay.

**Lưu ý:** P0 hiện chỉ có một văn bản `nda-v1`. Văn bản này được render, băm, và khoá cố định sau publish (ADR-012 Q3, HANDOVER rule 16). Nếu cho upload file hoặc có nhiều mẫu thì hash phải tính trên file hoặc trên từng mẫu, nên cần một ADR mới. File upload có thể đi qua pipeline quét ClamAV và `go-filescan` sẵn có của job-service.

## 2. Xem trước NDA phải trông uy tín

Bản xem trước hiển thị như một hợp đồng thật, ví dụ dạng PDF, để người xem tin tưởng. Cần tham khảo cách các nền tảng nước ngoài và Việt Nam đang trình bày NDA hoặc hợp đồng.

**Lưu ý:** render hoặc preview PDF có thể cần thêm thư viện. Theo CLAUDE.md phải hỏi trước khi thêm dependency.

## 3. Đăng job bằng file brief

Khi đăng job, client có thể upload file yêu cầu (theo template của Prova hoặc file tự do). Prova nhận diện nội dung và điền sẵn các trường của wizard. Sau đó client vẫn chỉnh sửa tay như hiện tại.

**Lưu ý:** cần quyết định cách trích thông tin, dùng parser theo template hay LLM qua ai-service. Đây là quyết định kiến trúc, nên ghi vào ADR.

## 4. Khoảng ngân sách Min–Max quá rộng

**Đã làm (19/10, nhánh `feature/job-estimate-vn`):** ngân sách = đơn giá ngày công VN × khối lượng, khoảng còn khoảng 1,5–1,9 lần. Xem [ADR-013](../decisions/013-job-budget-vn-rates-effort.md).

Đã có người nhận xét rằng gợi ý kiểu 500.000–5.200.000 là không hợp lý. Khoảng hợp lý phải hẹp hơn, kiểu 4.000.000–5.200.000.

**Lưu ý:** phần này thuộc [ADR-009](../decisions/009-job-budget-pricing.md). `POST /pricing/job-budget` dùng bảng quantile từ dữ liệu Upwork, và bước 3 của wizard điền sẵn P25–P75. Nhiều khả năng khoảng P25–P75 theo category quá rộng. Cần xem lại cách tính, ví dụ thu hẹp quantile hoặc tách nhóm mịn hơn khi đủ dữ liệu.

## 5. Ước lượng thời gian hoàn thành dự án

**Làm một phần (19/10):** wizard gợi ý số ngày công và cảnh báo khi thời hạn ngắn hơn. Không có thời hạn theo ngày lịch vì dữ liệu chỉ có lúc hợp đồng đóng. Cần nhãn "thời điểm bàn giao thật" (dữ liệu Prova) hoặc một model đã train; xem ADR-013, mục Việc mở.

Gợi ý thời gian hoàn thành cho từng dự án, đặt cạnh gợi ý ngân sách.

**Lưu ý:** cần dữ liệu thời hạn thực tế. Phải kiểm tra bộ dữ liệu Upwork (hashiromer) đang dùng cho ADR-009 có trường thời gian hay không.
- **Nếu có:** làm baseline theo nhóm, giống cách làm ngân sách.
- **Nếu không:** cần nguồn dữ liệu khác, có thể phải **train model**. Phải đặt cổng đánh giá trước khi xem số, như ADR-009 đã làm.

## Việc khác còn chờ (từ P0)

- Chọn cách xử lý nhánh `feature/luong-a-p0`: merge vào `feature/auth-privy`, tạo PR, hoặc giữ nguyên.
- Owner duyệt ADR-012 và chạy UAT U1–U15 (HANDOVER §9).
- Hai container `p3e2e` và `job-test-pg` vẫn đang chạy và có thể tắt.
