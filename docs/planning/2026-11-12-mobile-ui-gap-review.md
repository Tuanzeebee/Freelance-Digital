# Rà UI mobile so với web và backend (12/11/2026)

Mục đích: trước khi nối API (kế hoạch `docs/superpowers/plans/2026-11-12-mobile-backend-integration.md`), liệt kê chỗ UI mobile khác backend/web. **Chưa sửa gì.** Mỗi mục X (xóa/đổi) và T (thêm) chờ owner quyết; cột "Đề xuất" là ý kiến của Claude.

Nguồn đối chiếu: `apps/mobile/lib/features/*` · `apps/web/lib/{profile,jobs,assets,orders,chat,notifications}.ts` · handler/entity của user-service, job-service, asset-service, escrow-service.

## Đã khớp, không cần hỏi

- **Onboarding:** persona / source / domains / primary_goal gửi đúng `PUT /me/onboarding` (ADR-040).
- **Marketplace:** loại tài sản (`source_code`, `template_web`, `mobile_app`, `workflow`), giấy phép, sắp xếp, khoảng giá (`min_vnd`/`max_vnd`).
- **Đơn hàng:** 8 trạng thái, VietQR (ngân hàng, số tài khoản, nội dung, hạn), xác nhận, khiếu nại, lịch sử.
- **Hồ sơ:** mức giá dịch vụ (`hourly_rate`), bio, kỹ năng, avatar có API.
- **Chat:** danh sách hội thoại, tin nhắn, trạng thái online, chủ đề trao đổi (= `context`).
- **Thông báo:** đọc một, đọc tất cả.

## X — UI mobile có nhưng backend KHÔNG có

| # | Ở đâu | Mobile đang có | Backend thực tế | Đề xuất |
|---|---|---|---|---|
| X1 | Hồ sơ công khai, chi tiết sản phẩm | Nút **Theo dõi / Đang theo dõi** | Không có tính năng follow | Xóa |
| X2 | Thẻ tài sản ở Trang chủ, chi tiết sản phẩm | **Yêu thích / Bỏ yêu thích** | Không có favorite | Xóa |
| X3 | Danh sách job, AI Matching | **Lưu job**, "Chỉ xem job đã lưu", **Lưu freelancer** | Không có bookmark | Xóa |
| X4 | Chi tiết sản phẩm | "4.8 (124 đánh giá)" cho sản phẩm, "Phản hồi <1h", "312 sản phẩm" | Chỉ có đánh giá **người dùng** (`rating_avg`, `rating_count`); không có thời gian phản hồi hay số sản phẩm | Thay bằng điểm đánh giá người bán; bỏ "phản hồi" và "số sản phẩm" |
| X5 | Đăng job, Ứng tuyển | Chọn tiền **AVAX** | Chỉ VND (`budget_*_vnd`, `price_vnd`); ADR-011 | Xóa AVAX |
| X6 | Đăng job | **Hình thức làm việc** Remote / Hybrid / On-site | Không có trường này | Xóa |
| X7 | Đăng job | Danh mục: Blockchain & Smart Contract, Frontend, Mobile App, UI/UX Design | 6 danh mục cố định: `design`, `programming`, `blockchain`, `writing`, `marketing`, `music` | Đổi sang 6 danh mục backend |
| X8 | Đăng job | Thời gian: "2–4 tuần", "1–2 tháng"… | `duration_days` (số ngày) + `deadline` (ngày, tùy chọn) | Đổi sang nhập số ngày + chọn hạn chót |
| X9 | Job đang ứng tuyển | Trạng thái **Phỏng vấn**, **Đề nghị** | `submitted` / `withdrawn` + `rejected` + cần xác nhận lại sau khi job sửa + có hợp đồng | Đổi thành: Đã gửi · Cần xác nhận lại · Đã từ chối · Đã rút · Có hợp đồng |
| X10 | Ứng tuyển | **Link portfolio** + **đính kèm file** | Proposal chỉ có `price_vnd`, `days`, `cover_letter` | Xóa (người dùng dán link vào thư giới thiệu) |
| X11 | Quản lý job | Nút **Tạo escrow / Xem trước Smart Escrow** khi chọn freelancer | Chọn freelancer = tạo **hợp đồng** (`POST /jobs/:id/contracts`); hợp đồng job không giữ tiền | Đổi thành "Tạo hợp đồng" |
| X12 | Quản lý job | Trạng thái job **Đang thực hiện** | Job chỉ có `draft` / `open` / `closed`; phần "đang làm" nằm ở hợp đồng | Tab: Nháp · Đang mở · Đã đóng; việc đang làm chuyển sang Hợp đồng |
| X13 | Quản lý job | Proposal: Chấp nhận / Từ chối / Hoàn tác | Client chỉ đánh dấu `new` → `viewed` → `shortlisted` / `rejected`; "chấp nhận" = tạo hợp đồng | Đổi thành: Đưa vào danh sách chọn · Từ chối · Tạo hợp đồng |
| X14 | Marketplace | Bộ lọc **Giấy phép** và **Chỉ tài sản on-chain** | API tìm kiếm không lọc 2 trường này (chỉ q, category, asset_type, giá, sort) | Xóa 2 bộ lọc (lọc phía máy chỉ đúng trên 1 trang, gây sai) |
| X15 | Ví | **Nạp / Rút / Chuyển tiền**, số dư **Staked**, "Tổng số dư" | Không có ví giữ tiền hộ. Có `/me/escrow-summary` (đang bảo chứng, tạm giữ, chờ chi trả, đã chi trả, đã hoàn) và `/me/payout-accounts` | Xóa Nạp/Rút/Chuyển/Staked; thay bằng số liệu escrow-summary (VND) + số dư AVAX Fuji gắn nhãn demo |
| X16 | Ví, Thu nhập/Chi tiêu | Biểu đồ 7/30/90 ngày theo loại "Dịch vụ freelance / Bán sản phẩm số" | Không có API thống kê theo ngày; chỉ có danh sách đơn `/me/orders` | Tính từ danh sách đơn (chỉ phần bán sản phẩm số); bỏ loại "Dịch vụ freelance" vì hợp đồng job không qua tiền |
| X17 | KYC | Loại giấy tờ **Giấy phép lái xe**; "CMND/CCCD" gộp một | Chỉ `cccd`, `cmnd`, `passport` | Ba lựa chọn: CCCD · CMND · Hộ chiếu |
| X18 | 2FA | Dòng nhãn vai trò Freelancer / Client / **Moderator / Admin / Super Admin** | Mobile không có admin | Xóa dòng nhãn vai trò |
| X19 | Sửa hồ sơ | **AI cập nhật thông tin**, **Đề xuất kỹ năng từ AI** | Không có API (web cũng chỉ là mock `ASSIST_IS_MOCK`) | Xóa |
| X20 | Đánh giá | Tự chọn "Vai của bạn" và đánh giá bất kỳ ai | Chỉ đánh giá được sau đơn hoàn tất, theo `/profiles/me/review-eligibility` (vai do đơn quyết định) | Đổi: danh sách đơn chờ đánh giá → chọn đơn → chấm sao + nhận xét |
| X21 | Hồ sơ của tôi | Thống kê "Đã bán", "Doanh thu", "Giao dịch", "Tham gia 03/2023", huy hiệu "Sẵn sàng hợp tác" | Overview có: điểm và số đánh giá, dự án hoàn thành, NFT sở hữu, ví đã liên kết, thu nhập theo tiền tệ, điểm uy tín, hoạt động | Hiển thị đúng các số của overview; bỏ "Giao dịch", "Tham gia", "Sẵn sàng hợp tác" |
| X22 | Trang chủ | Mục **Freelancer nổi bật** | Không có API danh sách freelancer công khai | Ẩn mục này (giữ code), bật lại khi có API |
| X23 | Đăng nhập | Nút **GitHub** | Privy Flutter không hỗ trợ GitHub | Xóa trên mobile, giữ Google |

## T — Backend/web có nhưng mobile THIẾU

| # | Khu vực | Cần thêm | Bắt buộc? | Đề xuất |
|---|---|---|---|---|
| T1 | Đăng job | **Loại dự án** (một lần / dài hạn), **Cấp độ** (cơ bản / trung bình / chuyên gia), **Sản phẩm bàn giao** (1–10 dòng), **Kiểu ngân sách** (cố định / khoảng) | **Có**, backend từ chối publish nếu thiếu | Thêm |
| T2 | Đăng job | Đối tượng người dùng, link Figma, tóm tắt công khai, logo | Không | Thêm |
| T3 | Đăng job | **Chế độ hiển thị**: Công khai / Ẩn danh / NDA + chọn mẫu NDA + phí phạt | Không, mặc định Công khai | Thêm, chỉ chọn mẫu có sẵn (không soạn NDA trên mobile) |
| T4 | Chi tiết job | Cổng **ký NDA** trước khi xem mô tả, số người ứng tuyển, file đính kèm | Có, với job NDA | Thêm |
| T5 | Freelancer | **Lời mời ứng tuyển** (xem / từ chối), **xác nhận lại** đề xuất khi job sửa | Có | Thêm |
| T6 | Client | Lịch sử sửa job, đóng job kèm lý do, mở lại job, mời freelancer từ AI Matching | Có | Thêm |
| T7 | **Hợp đồng (mới)** | Danh sách, chi tiết văn bản, ký / gửi / từ chối / hủy, tiến độ, **bảng task**, **bàn giao** (nộp file, nghiệm thu, yêu cầu sửa), chấm dứt | Có, đây là nửa sau của luồng job | Thêm đủ; bảng task có thể làm sau cùng trong P4 |
| T8 | Chi tiết sản phẩm | Xem trước: cây thư mục, README, ngôn ngữ; số file, dung lượng, phiên bản, mức kiểm tra trùng | Không | Thêm |
| T9 | **Người bán (mới)** | Đăng bán tài sản (upload + ảnh + giá), tài sản của tôi, sửa / tạm dừng / gỡ | Có, nếu mobile cho bán | Thêm |
| T10 | **Tài khoản nhận tiền (mới)** | Khai báo tài khoản ngân hàng nhận tiền bán hàng `/me/payout-accounts` | Có, người bán cần để nhận tiền | Thêm vào Cài đặt |
| T11 | **Tranh chấp (mới)** | Danh sách vụ, chi tiết + timeline, nộp bằng chứng, phản hồi người bán, kháng nghị | Có | Thêm |
| T12 | KYC | Khai báo họ tên, ngày sinh, số giấy tờ, ngày hết hạn / không thời hạn; đồng ý điều khoản; selfie theo mã thử thách; trạng thái và lý do từ chối | **Có**, backend bắt buộc | Thêm |
| T13 | 2FA | Mã khôi phục (xem / tạo lại), tắt 2FA | Có | Thêm |
| T14 | Cài đặt | **Ví đã liên kết**: thêm / gỡ ví | Có | Thêm |
| T15 | Hồ sơ | Tên hiển thị, tiêu đề, đổi username, quốc gia / vị trí / múi giờ, email liên hệ, GitHub / Twitter / Telegram, link portfolio; tab hoạt động; danh sách đánh giá nhận được | Không | Thêm |
| T16 | Onboarding | 4 lĩnh vực còn thiếu: Marketing số, Viết & dịch, Giáo dục & coaching, Khác | Không | Thêm |
| T17 | Thông báo | Hiển thị đủ 31 loại thông báo và bấm vào thì mở đúng màn | Có | Thêm |
| T18 | Chat | Lưu trữ hội thoại, gắn ngữ cảnh (job / đơn / hợp đồng), đã xem, tìm người để nhắn mới | Có | Thêm |

## Quyết định của owner

12/11/2026, owner: **X1–X23 đồng ý hết theo đề xuất; T1–T18 thêm hết theo đề xuất.**

Phân bổ vào kế hoạch (`docs/superpowers/plans/2026-11-12-mobile-backend-integration.md`):

- **Phase U (dọn UI, sau P0, trước P1):** X1, X2, X3, X4, X5, X6, X10, X14, X17, X18, X19, X22, X23 — chỉ xóa hoặc đổi nhãn, làm được ngay trên dữ liệu mẫu.
- **Đổi cùng lúc với nối API** (vì hình dạng phụ thuộc model thật): X7, X8, X9, X11, X12, X13 → P3 · X20, X21 → P2 · X15, X16 → P7.
- **Thêm:** T16, T14 → P1 · T12, T13, T15 → P2 · T1–T6 → P3 · T7 → P4 · T8, T9, T10, T11 → P5 · T17, T18 → P6.

**Bổ sung khi làm Phase U (12/11/2026, owner chọn):**

| # | Ở đâu | Mobile đang có | Quyết định |
|---|---|---|---|
| X24 | Chi tiết sản phẩm | "Đã bán N" | Xóa (API tài sản công khai không có số lượt bán) |
| X25 | Thẻ tài sản ở Trang chủ | Sao "4.8 (156)" | Xóa (không có đánh giá sản phẩm) |
| X26 | Đăng job, Ứng tuyển | Tiền USDT (US$) | Xóa, chỉ VND |
| N1 | Chi tiết sản phẩm | Giá gốc gạch ngang + "−26%" | **Giữ** (owner không chọn xóa) |
