# ADR-005: Đăng nhập không cần đăng ký — ví (MetaMask/OKX/Core), Google/GitHub, mã email

- **Trạng thái:** Accepted (2026-09-29). Apple Sign in hoãn. **Một phần bị thay bởi [ADR-010](010-independent-login-privy-wallet.md) (2026-10-16):** đăng nhập Google/GitHub/mã email chuyển sang Privy, và bỏ auto-link theo email (D3). Mục 2.2 và 2.4 vẫn giữ.
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Tham chiếu:** [01_AUTH_WALLET.md](../../services/user-service/01_AUTH_WALLET.md), quyết định D1–D6 của Module 01

## 1. Bối cảnh

Module 01 đang có đăng ký bằng email + mật khẩu (register → OTP → login), SIWE, Google OAuth và TOTP. Owner muốn bỏ bước đăng ký: người dùng chỉ **đăng nhập**, lần đầu thì tài khoản tự được tạo. Có ba cách đăng nhập:

- **Ví:** chỉ MetaMask, OKX, Core.
- **Social:** Google, GitHub, Apple.
- **Email:** nhập email, nhận mã 6 số, nhập mã là vào.

Bản UI mock được gửi kèm có logic giả, không được dùng lại: OTP sinh ngay ở client, ví gán ngẫu nhiên, phiên lưu trong localStorage, role do client tự chọn, message ký không phải SIWE và dùng chain Arbitrum. Chỉ lấy lại phần giao diện.

## 2. Quyết định

1. **Email passwordless.** Thêm hai endpoint:
   - `POST /auth/email/start {email}`: luôn trả 202 để không lộ email nào đã có tài khoản. Mã được băm SHA-256 rồi lưu Redis với key `auth:emailcode:<sha256(email)>`, TTL 10 phút. Giới hạn 3 lần / 15 phút cho mỗi email và 10 lần / giờ cho mỗi IP.
   - `POST /auth/email/verify {email, otp}`: sai quá 5 lần thì mã bị huỷ. Nếu email chưa có tài khoản thì tạo tài khoản `active`, vì mã đã chứng minh người dùng sở hữu hộp thư. Tài khoản `pending_verification` còn lại từ luồng mật khẩu cũ sẽ được kích hoạt. Tài khoản đã bật TOTP vẫn phải qua bước `mfa_token`. Token có `amr=["otp"]`.
2. **Luồng mật khẩu:** giữ nguyên API (`/auth/register`, `/auth/login`, forgot/reset) nhưng bỏ khỏi UI. Tài khoản cũ đăng nhập bằng mã email.
3. **OAuth nhiều provider.** Route chung `/auth/oauth/:provider` và `/auth/oauth/:provider/callback`. Usecase nhận `map[string]oauth.Provider`. Provider lạ hoặc chưa có credentials trả `OAUTH_NOT_CONFIGURED`. Quy tắc liên kết D3 giữ nguyên: chỉ auto-link khi provider xác nhận email đã verified.
   - **GitHub** không có id_token. Identity lấy từ `GET /user` (id số, ổn định) và `GET /user/emails`. Chỉ dùng email `primary` nếu đã `verified`. Env: `GITHUB_CLIENT_ID/SECRET/REDIRECT_URL`.
   - Lỗi ở callback giờ redirect về `{APP_URL}/oauth/callback?status=error&code=…` thay vì trả JSON, vì đây là điều hướng của trình duyệt. Web có trang `/oauth/callback`.
   - Migration 0007 mở CHECK `provider IN ('google','github','apple')`.
4. **Ví:** wagmi v2 `injected` với EIP-6963 phát hiện ví theo `rdns`. Web chỉ hiện `io.metamask`, `com.okex.wallet`, `app.core.extension`; ví chưa cài thì hiện link cài đặt. Đăng nhập dùng SIWE hiện có. Không thêm dependency.
5. **Onboarding:** tài khoản tạo trong vòng 5 phút được coi là mới (`created_at` của `/me`). Đây là heuristic. Nếu cần chính xác, thêm cờ `is_new` vào auth response.

## 3. Hệ quả / việc còn mở

- **Apple (hoãn):** cần Apple Developer Program, Services ID và key `.p8`. `client_secret` là JWT ES256; dùng stdlib là đủ. Callback của Apple là `form_post` cross-site, nên cookie SameSite=Lax chứa state/verifier sẽ **không** được gửi kèm. Khi làm Apple phải chuyển state và verifier sang Redis. Email private relay không auto-link được.
- **Mobile web:** chưa có WalletConnect, nên ví chỉ dùng được trong in-app browser của ví. WalletConnect cần thêm dependency và projectId.
- Cookie OAuth phụ thuộc vào việc callback và app chạy cùng host (localhost khác port vẫn được). Production phải đặt callback sau cùng domain với web.
