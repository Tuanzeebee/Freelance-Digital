# ADR-047: Marketplace cart

- **Status:** Proposed (13/11/2026)
- **Context:** ADR-003 (asset management), ADR-004 / ADR-011 (escrow, VietQR là tiền thật), spec `docs/superpowers/specs/2026-11-13-marketplace-cart-design.md`

## Context

Người mua muốn gom nhiều dự án rồi mua một lượt. Header web đã có một giỏ hàng nhưng chỉ là
dữ liệu mẫu: giá ETH, quy đổi USD cứng, thanh toán giả. Phần này trái ADR-011. Escrow-service
tạo **một đơn cho một Asset** (một mã QR, một khoản ký quỹ). Module này đã đóng và đang chờ
làm lại phần pháp lý.

## Decision

1. **Giỏ lưu trên server, trong asset-service.** Bảng `cart_items(buyer_id, asset_id, added_at)`,
   API `/api/v1/me/cart`. Asset-service đã giữ trạng thái niêm yết, giá, người bán và
   entitlement, nên tự kiểm được món nào mua được mà không cần gọi service khác.
2. **Không gộp thanh toán.** Người mua chọn một hoặc nhiều món. Mỗi món vẫn là một đơn escrow
   riêng, trả lần lượt qua `CheckoutPanel` hiện có. Đơn chỉ được tạo khi tới lượt món đó.
   Escrow-service giữ nguyên.
3. **Giỏ không lưu giá.** Giá đọc từ `assets` mỗi lần xem. Món không còn mua được vẫn hiện
   kèm lý do, không tự xoá.
4. **Món đã mua rời giỏ** trong cùng transaction với `GrantEntitlement`.
5. Giới hạn 50 món mỗi giỏ. Chỉ người đã đăng nhập mới có giỏ.

## Consequences

- Mua N món nghĩa là N lần chuyển khoản. Giao diện phải nói rõ điều này.
- Muốn một mã QR cho cả giỏ thì phải có ADR mới sửa escrow-service: đơn gộp, đối soát webhook,
  hoàn tiền từng phần.
- Mobile dùng lại cùng API, không cần backend thêm.
