# Hồ sơ pháp lý trong user-service, để điền sẵn thông tin pháp lý của hợp đồng (22/10/2026)

- **Người yêu cầu:** owner (Tuan), 22/10/2026. Chọn phương án (b) ở [đề xuất tối ưu form](2026-10-22-toi-uu-form.md) §5 Q2.
- **Trạng thái:** yêu cầu, **chưa có spec hay plan**. Mức **P1**, không chặn P0 của Đợt 3 Phần A.
- **Tên module:** owner gọi là "Module 01". Trong repo, Module 01 là đăng nhập và ví (`services/user-service/01_AUTH_WALLET.md`); hồ sơ người dùng là **Module 02** (`services/user-service/02_PROFILE_PORTFOLIO.md`, migration `0005_profile_module`). Hồ sơ pháp lý thuộc phần hồ sơ, nên plan viết theo Module 02. Owner xác nhận lại tên khi duyệt.

## Mục tiêu

Người dùng lưu **một lần** tên pháp lý và địa chỉ (và với freelancer, danh sách thành phần có sẵn hay dùng) trong Hồ sơ. Màn hợp đồng điền sẵn các trường này vào form thông tin pháp lý của **hợp đồng chưa ký**. Người dùng vẫn phải bấm Lưu trên hợp đồng; khi lưu, nội dung đi vào version mới của hợp đồng như hiện nay.

## Nguyên tắc (owner chốt)

1. **Người dùng chủ động lưu và cập nhật** hồ sơ pháp lý. Không tự tạo từ hợp đồng, từ KYC hay từ tên hiển thị.
2. **Không bao giờ tự sửa hợp đồng.** Đổi hồ sơ không đụng hợp đồng `signed`, `terminated`, `cancelled`, `declined`, và cũng không tự lưu vào hợp đồng `draft`/`sent`. Chỉ điền sẵn vào form đang mở khi form của hợp đồng đó còn trống.
3. **Không gọi service → service** (CLAUDE.md). Web đọc hồ sơ qua gateway (`/profiles/me*`, đã `RequireAuth`) rồi điền vào form. job-service không gọi user-service.

## Hiện có (đã kiểm 22/10)

- `profile.profiles` (0005): `display_name`, `bio`, `headline`, `country`, `languages`, `hourly_rate`, `kyc_status`… **Không có** tên pháp lý hay địa chỉ.
- `kyc_submissions` (0005, 0006): ảnh giấy tờ ở bucket riêng, `ocr_result` được che trước khi tới client, ảnh gốc bị xoá sau khi duyệt. **Không dùng KYC làm nguồn điền sẵn** ở bản này.
- Route `GET`/`PATCH /profiles/me` (`profile_handler.go`) và gateway `/profiles/me*` (RequireAuth) đã có.
- Thông tin pháp lý trong hợp đồng: `PUT /contracts/:id/party {legal_name 1–200, address 1–300, background ≤ 30 mục × 2 trường 1–120}`, cấm ký tự điều khiển và ký tự định dạng Unicode (D5 Đợt 2). Hồ sơ phải dùng **cùng luật** để giá trị điền sẵn luôn lưu được.

## Phác thảo (để spec chốt)

- Migration mới ở user-service: bảng `profile.legal_profiles(profile_id PK, legal_name, address, background JSONB, updated_at)`, hoặc thêm cột vào `profiles`. Dữ liệu cá nhân (NĐ 13/2023): không cache public, không vào event, không log, xoá được theo yêu cầu (khác hợp đồng đã ký).
- Route: `GET /profiles/me/legal`, `PUT /profiles/me/legal` (limiter ghi), chỉ chủ tài khoản.
- Web: mục "Thông tin pháp lý" trong Hồ sơ. Ở hợp đồng chưa ký, form trống thì điền sẵn và hiện câu "Lấy từ Hồ sơ, bấm Lưu để dùng cho hợp đồng này". Có nút "Lưu vào Hồ sơ" (tuỳ chọn) để người dùng chủ động cập nhật ngược lại.

## Hỏi owner khi viết spec

- Bảng riêng hay cột trong `profiles`?
- Có lưu `background` (thành phần có sẵn) trong hồ sơ không, hay chỉ tên và địa chỉ?
- Có cần nhiều hồ sơ pháp lý (cá nhân / công ty) không?
- Sau này có đối chiếu tên pháp lý với KYC đã duyệt không (cần ADR riêng)?
