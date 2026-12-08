# ADR-055: Bản Prova Mobile cho Google Play

- **Trạng thái:** Accepted (owner duyệt Q1–Q4 ngày 18/11/2026). Q5 là mặc định, chờ owner bác nếu không đồng ý.
- **Người quyết định:** Tuan (owner)
- **Tham chiếu:** [báo cáo gap](../planning/2026-11-18-web-mobile-gap-analysis.md), [plan](../superpowers/plans/2026-11-18-mobile-google-play-release.md), [ADR-011](011-payment-vietqr-primary-crypto-demo.md), [ADR-045](045-mobile-data-layer-and-auth.md), [ADR-048](048-subscription-ai-credits.md), [ADR-050](050-asset-license-tiers.md), [ADR-053](053-order-problem-reports-post-release-claims.md)

ADR này không khẳng định app chắc chắn được duyệt. Đây là ghi chú kỹ thuật, không phải tư vấn pháp lý.

## 1. Bối cảnh

Owner muốn phát hành Prova Mobile trên Google Play. Mobile đang có luồng mua bằng VietQR, ví nhúng, số dư AVAX testnet, chat, hồ sơ công khai và job do người dùng tạo. Chính sách Play đọc ngày 18/11/2026 đặt các yêu cầu sau:

- Hàng số bán trong app phải dùng Play Billing, trừ ngoại lệ hẹp. App chỉ để dùng thì không bán và không dẫn người dùng tới nơi trả tiền.
- App có nội dung người dùng phải có điều khoản được chấp nhận, báo cáo trong app và chặn người dùng.
- App có tạo tài khoản phải cho xoá tài khoản trong app và trên web.
- Phải có Chính sách bảo mật công khai, mở được trong app, khớp khai báo Data safety.
- Tính năng ví, tài sản mã hoá có khai báo riêng; Việt Nam không nằm trong danh sách quốc gia được phép.
- Quyền đọc ảnh và media chỉ cho app có nhu cầu cốt lõi; app còn lại dùng photo picker.
- Target API 36 và thư viện native căn 16 KB.

## 2. Quyết định

| # | Quyết định | Nguồn |
|---|---|---|
| Q1 | Phát hành trên Google Play | Owner |
| Q2 | Gói dịch vụ: trong app chỉ xem gói và dùng AI Credit, mua trên web | Owner |
| Q3 | Người bán trên mobile chỉ sửa giá và bật/tắt gói. Gói Độc quyền quản lý trên web | Owner |
| Q4 | ADR-053 phải hoàn thiện và được duyệt trước phần sau mua | Owner |
| Q5 | Bản Play không bán tài sản trong app, kể cả VietQR | Mặc định do Claude đề xuất, chờ owner bác nếu không đồng ý |

### D1. Một cờ build

`PROVA_STORE_BUILD=true` (đọc qua `AppConfig.storeBuild`) tạo bản Play. Bản thường giữ nguyên hành vi để phát triển và thử nội bộ. Không có cờ lúc chạy, nên người dùng và server không bật lại được đường mua.

### D2. Chỉ xem và dùng

Bản Play không có nút mua, QR, tiếp tục trả tiền, nâng gói, gia hạn, giá khuyến mãi hay link tới trang thanh toán. Route `/checkout/:id` chuyển về chi tiết tài sản. Chỉ được dùng đúng một câu trung tính, không gắn link: `Giao dịch mua được thực hiện trên website Prova.`

### D3. Không có bề mặt crypto

Bản Play không tạo ví nhúng, không đăng nhập bằng ví, không hiện ví liên kết, AVAX hay Fuji. NFT chỉ là bằng chứng kỹ thuật, không có giá hay giao dịch.

Cập nhật 08/12/2026: bản Play dùng lại Privy (đăng nhập Google và email) trên máy Android 9 trở lên; máy Android 7–8 vẫn cài được và đăng nhập bằng email OTP qua Gateway. Privy trong bản Play vẫn không tạo ví nhúng.

### D4. An toàn nội dung

Notification-service lưu chặn và báo cáo. Chặn có hiệu lực ở server cho tin nhắn và cuộc gọi. Báo cáo đọc qua `admin_read.safety_reports`. Người dùng phải đồng ý `PlatformTermsVersion` trước khi dùng app.

### D5. Xoá tài khoản

`POST /me/deletion` khoá tài khoản ngay, sau 30 ngày thì ẩn danh và xoá dữ liệu cá nhân. Dữ liệu đơn hàng và vụ việc được giữ theo định danh đã ẩn danh. Các service khác xử lý qua sự kiện RabbitMQ.

### D6. Dữ liệu và quyền

Chọn ảnh, tệp qua picker hệ thống; manifest loại `READ_EXTERNAL_STORAGE` và `READ_MEDIA_*` do plugin kéo vào. Trước KYC có màn thông báo dữ liệu. `url_launcher` chỉ mở các trang pháp lý cố định.

## 3. Hệ quả

- Chọn gói giấy phép khi mua, giỏ hàng trên mobile và BE-01, BE-02 trong báo cáo gap ra khỏi phạm vi. Chúng chỉ quay lại nếu Google hoặc tư vấn chính sách xác nhận được phép mua trong app, kèm ADR mới.
- Người mua trên web vẫn thấy đơn, tải gói, xác nhận và khiếu nại trên mobile.
- Owner phải cung cấp thông tin pháp lý, tài khoản reviewer và khai báo Play Console trước khi nộp (O1–O9 trong plan).

## 4. Nguồn chính sách

[Target API](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) · [16 KB](https://developer.android.com/guide/practices/page-sizes) · [Payments](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en) · [Giải thích Payments](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en) · [Ví và sàn crypto](https://support.google.com/googleplay/android-developer/answer/16329703?hl=en) · [Nội dung blockchain](https://support.google.com/googleplay/android-developer/answer/13607354?hl=en) · [UGC](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) · [User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) · [Xoá tài khoản](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) · [Quyền truy cập ảnh](https://support.google.com/googleplay/android-developer/answer/14115180?hl=en)
