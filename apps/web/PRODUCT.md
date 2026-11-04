# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Người mua / client và freelancer / người bán**: mua bán tài sản số, đăng job, nhận job, thanh toán qua VietQR.
- **Nhân viên Prova (ADMIN, SUPER_ADMIN, MODERATOR, người duyệt KYC)**: dùng Prova Admin trên desktop mỗi ngày để duyệt hàng đợi KYC, xử lý tranh chấp và báo cáo vi phạm, tra cứu và khoá/mở khoá user, xem số liệu và tự dựng truy vấn (owner xác nhận 04/11/2026: cả bốn việc đều thường xuyên).

## Product Purpose

Prova là sàn giao dịch tài sản số và job freelance: AI ghép job với freelancer, escrow giữ tiền trung gian, NFT chứng nhận quyền sở hữu tài sản. Prova Admin giúp nhân viên giữ sàn an toàn và chạy được: xử lý việc đang chờ trước, rồi theo dõi số liệu.

## Positioning

Bằng chứng sở hữu và giao dịch có thể kiểm chứng: tài sản được mint NFT, hash nội dung và giao dịch nằm trên chuỗi (Avalanche), dữ liệu admin chỉ đọc qua view `admin_read.*`.

## Operating Context

- Admin làm việc trên màn hình desktop, phiên dài, chuyển qua lại giữa hàng đợi, trang chi tiết user và bảng số liệu.
- Mọi dữ liệu admin đi qua engine truy vấn chỉ đọc (ADR-036); khoá user, đóng job, duyệt KYC là hành động có kiểm quyền ở server.

## Capabilities and Constraints

- Tiền thật chỉ qua VietQR, hiển thị VND. Ví crypto chỉ là demo trên Fuji 43113, luôn gắn nhãn demo (ADR-011).
- Tiếng Việt mặc định, có tiếng Anh song song.
- Next.js 14, React 18, Tailwind v4, shadcn/ui, motion/react; three.js được owner cho phép cho một cảnh 3D lazy ở Admin (04/11/2026).
- Màn mock (Luồng mô phỏng, DisputeView) sẽ bị thay khi nối `/staff/*` thật.

## Brand Commitments

- Tên Prova, logo `LogoSVG` / `public/prova-logo*.svg`.
- Màu brand cobalt `#0052FF` (dark `#3B82F6`), navy `#0A2540`; font Plus Jakarta Sans + JetBrains Mono cho hash, địa chỉ, số kỹ thuật.

## Evidence on Hand

Số liệu thật lấy từ `/admin/query`; không có testimonial, khách hàng hay benchmark nào được phép bịa.

## Product Principles

1. Việc đang chờ người xử lý đứng trước số liệu.
2. Mọi con số đến từ dữ liệu thật, không có số trang trí.
3. Hành động có hậu quả (khoá, đóng job, duyệt) luôn hỏi lý do và hiện kết quả.
4. Thứ gì có thể kiểm chứng (hash, địa chỉ, id) thì hiện được và copy được.

## Accessibility & Inclusion

WCAG AA: tương phản 4.5:1, bàn phím đầy đủ, `focus-visible` rõ, tôn trọng `prefers-reduced-motion`.
