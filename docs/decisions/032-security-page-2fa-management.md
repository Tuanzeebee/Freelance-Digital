# ADR-032: Trang Bảo mật và quản lý 2FA

**Trạng thái:** Đã chấp nhận (2026-10-30). Giai đoạn 1 và 2 đã làm; giai đoạn 3 (phiên đăng nhập) và 4 (cảnh báo, lịch sử bảo mật) chưa làm.

## Bối cảnh

Phần lõi TOTP đã có từ Module 01, nhưng còn các lỗ hổng:

- `/2fa/setup`, `/2fa/confirm` và `DELETE /2fa` không có rate limit.
- Tắt 2FA không đếm số lần sai, nên token bị lộ có thể dò mã.
- Tắt 2FA không đăng xuất các thiết bị khác.
- Web không có nút tắt 2FA, không biết còn bao nhiêu mã khôi phục và không tạo lại được.

## Quyết định

1. **Bộ đếm chung cho đăng nhập và step-up.** `countMFAAttempt` dùng chung cho `/auth/mfa/verify`, `DELETE /2fa` và `POST /2fa/recovery-codes`: quá 5 lần sai trong 15 phút thì khóa tài khoản 15 phút. Nhờ vậy không thể chuyển việc dò mã từ luồng này sang luồng khác. Đổi lại, kẻ giữ token bị lộ có thể cố tình làm khóa đăng nhập của chủ tài khoản trong 15 phút. Rủi ro này chấp nhận được, vì khóa tạm thời nhẹ hơn nhiều so với để lộ 2FA.
2. **Mã sai khi đã đăng nhập trả 400, không phải 401.** Trên các route cần access token, `MFA_INVALID_CODE` là 400. Với 401, web tự refresh rồi gửi lại, nên một lần nhập sai bị tính hai lần. `/auth/mfa/verify` vẫn trả 401 vì lúc đó chưa có phiên.
3. **Tắt 2FA thu hồi mọi phiên khác trong cùng transaction.** Access JWT không mang `family_id`, nên phiên hiện tại được nhận ra qua refresh token (cookie hoặc body). Nếu không chứng minh được phiên đó là của người gọi thì thu hồi tất cả, kể cả phiên hiện tại. Access token của phiên bị thu hồi vẫn dùng được tối đa 15 phút; giai đoạn 3 sẽ xử lý.
4. **Tạo lại mã khôi phục cần step-up như tắt 2FA**, và nhận cả mã TOTP lẫn mã khôi phục, để người mất điện thoại nhưng còn mã vẫn tự cứu được. API mới: `GET /auth/2fa`, `POST /auth/2fa/recovery-codes`.
5. **Chỉ gọi `/2fa/setup` khi người dùng bấm "Bật 2FA".** Mỗi lần gọi là thay secret chưa xác nhận, nên mở tab Bảo mật không được kích hoạt nó.
6. **Hộp thoại mã khôi phục mới không đóng bằng Escape hay bấm ra ngoài**, vì mã chỉ hiện một lần. Người dùng phải bấm nút xác nhận đã lưu.

## Hệ quả

- Client ngoài web cần xử lý `MFA_INVALID_CODE` là 400 ở `POST /2fa/confirm` và `DELETE /2fa`.
- Mục "Cách đăng nhập" hiện chỉ có email và số ví, vì API chưa trả về việc tài khoản có liên kết Google/GitHub hay không.
