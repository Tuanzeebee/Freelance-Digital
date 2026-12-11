# Tóm tắt kiểm thử giao diện web — Prova

Người viết: Nguyễn Hữu Trọng (Frontend / UI Developer) · Nhóm C2SE.04

## Công cụ
- Unit/component: Vitest + Testing Library — 2.150 test pass (lần chạy 24/11/2026).
- E2E: Playwright cho các luồng đăng ký, mua, báo cáo vi phạm.
- Quy tắc giao diện: `apps/web/DESIGN.md`.

## Checklist kiểm tra tay trước khi demo
- [ ] Landing tải được, không lỗi console.
- [ ] Trang sản phẩm công khai: khách xem được asset/job khi chưa đăng nhập.
- [ ] Đăng nhập email OTP thành công, vào workspace đúng vai trò.
- [ ] Dashboard theo vai trò hiện số liệu chi tiêu/thu nhập.
- [ ] Đăng asset: ảnh xem trước hiện đúng.
- [ ] Đăng job, mở chat với freelancer từ kết quả AI Matching.
- [ ] Giỏ hàng: chọn nhiều asset, thanh toán VietQR từng món.
- [ ] Hiển thị ổn ở màn hình điện thoại (≤ 390 px).
