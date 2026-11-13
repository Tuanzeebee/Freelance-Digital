# Giỏ hàng Marketplace (web trước) — Design

- **Ngày:** 13/11/2026 · **Nhánh:** `feature/cart` (từ `origin/main` 5380ac27)
- **Quyết định:** ADR-047 (`docs/decisions/047-marketplace-cart.md`)
- **Phạm vi lần này:** asset-service + gateway + web. Mobile làm sau, dùng lại cùng API.

## 1. Mục tiêu

Người mua đang xem Marketplace có thể thêm dự án (Asset) vào giỏ, quay lại sau, tick chọn
**một hoặc nhiều** món rồi thanh toán. Giỏ lưu trên server, theo tài khoản, nên web và mobile
thấy cùng một giỏ.

Thành công khi:
- Thêm, xoá, xem giỏ đều chạy bằng dữ liệu thật. Header không còn mục mẫu, giá ETH hay quy đổi USD.
- Chọn N món rồi bấm "Thanh toán (N)" thì trả xong lần lượt cả N món qua checkout VietQR hiện có.
  Món nào trả xong tự rời giỏ.
- escrow-service không bị sửa.

## 2. Ràng buộc đã chốt

| Ràng buộc | Nguồn |
|---|---|
| Một đơn escrow = một Asset = một mã QR. Giỏ **không** gộp tiền: N món là N đơn, N lần chuyển khoản | Owner chọn 13/11; escrow-service đã đóng (`services/escrow-service/HANDOVER.md`), đang chờ làm lại pháp lý |
| Giỏ lưu trên server | Owner chọn 13/11 |
| Tiền hiển thị bằng VND; giá AVAX chỉ có trong checkout, gắn nhãn demo | ADR-011 |
| Identity chỉ từ header `X-User-*` do gateway ký | asset-service HANDOVER, nguyên tắc 4 |

## 3. Backend — asset-service

### 3.1 Dữ liệu

Migration `0010_cart_items`:

```sql
CREATE TABLE cart_items (
  buyer_id  uuid        NOT NULL,
  asset_id  uuid        NOT NULL REFERENCES assets(id),
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (buyer_id, asset_id)
);
CREATE INDEX cart_items_asset_id_idx ON cart_items (asset_id);
```

Dòng trong giỏ bị xoá cứng: quy tắc soft delete chỉ áp cho bảng User và Asset. Giỏ
không lưu giá; giá luôn đọc từ `assets` lúc xem, nên người bán đổi giá thì giỏ thấy giá mới.

### 3.2 API (gateway: `api.All("/me/cart", …)` và `api.All("/me/cart/*", …)`, `RequireAuth`, chuyển tới asset-service)

| Method | Path | Kết quả |
|---|---|---|
| GET | `/api/v1/me/cart` | `200 {items: CartItem[]}`, mới thêm lên đầu |
| POST | `/api/v1/me/cart` `{asset_id}` | `201` khi thêm mới, `200` khi món đã có sẵn (idempotent) |
| DELETE | `/api/v1/me/cart/:asset_id` | `200`, món không có trong giỏ cũng trả `200` |
| DELETE | `/api/v1/me/cart` | `200`, xoá toàn bộ giỏ |

`CartItem`:
```json
{ "asset_id": "uuid", "title": "…", "category": "…", "asset_type": "…",
  "cover_image_id": "…|null", "seller_id": "uuid", "price_vnd": 1500000,
  "available": true, "unavailable_reason": null, "added_at": "…" }
```
`unavailable_reason` nhận một trong các giá trị `UNLISTED`, `FROZEN`, `DELETED`, `OWNED`.
Món không mua được vẫn hiện để người mua thấy lý do. Hệ thống không tự xoá món này; người mua tự xoá.

Ảnh bìa: web ghép URL bằng `assetImageUrl(asset_id, cover_image_id, 'thumb')` có sẵn. Không có
tên người bán: asset-service không giữ tên, và không được gọi thẳng sang user-service.

Lỗi khi `POST`, tất cả trả `400`, `error.code`:
- `VALIDATION_ERROR`: `asset_id` không phải UUID
- `ASSET_NOT_FOR_SALE`: món không ở trạng thái `LISTED`, đã bị xoá hoặc đang bị đóng băng
- `OWN_ASSET`: người mua cũng là người bán
- `ALREADY_OWNED`: đã có entitlement
- `CART_FULL`: giỏ đã có 50 món

Asset không tồn tại trả `404 NOT_FOUND` (mã có sẵn của asset-service). Rate limit: đọc dùng `read`, ghi dùng
`h.rateLimit("cart", 60, time.Minute)`.

### 3.3 Layer

- `entity/cart.go`: struct `CartItem`.
- `repository`: query sqlc trong `queries/cart.sql`, gồm `ListCart` (join `assets` và ảnh bìa),
  `AddCartItem` (`ON CONFLICT DO NOTHING`, trả số dòng đã thêm), `RemoveCartItem`, `ClearCart`,
  `CartItemExists`. Thêm món là một câu `INSERT … WHERE count < 50`; hai request song song có
  thể vượt 50 thêm 1 món. Chấp nhận được vì giới hạn này chỉ để chống lạm dụng.
- `usecase/cart_usecase.go`: `List`, `Add` (kiểm `LISTED`, chủ sở hữu, entitlement, giới hạn), `Remove`, `Clear`.
- `handler/cart_handler.go`: chỉ đọc request và ghi envelope chuẩn.
- **Món đã mua rời giỏ:** `GrantEntitlement` (repository) xoá dòng `(account_id, asset_id)`
  khỏi `cart_items` trong cùng transaction với việc cấp quyền. Ở chiều ngược lại, entitlement
  bị thu hồi (hoàn tiền) thì món không quay lại giỏ.

### 3.4 Test

- Unit test usecase, coverage ≥ 80%: thêm được, thêm trùng, chưa niêm yết, món của mình,
  đã mua, giỏ đầy, xoá, xoá hết.
- Integration test handler với test DB: các trường hợp trên qua HTTP, cộng `GrantEntitlement`
  xoá món khỏi giỏ.
- Tên test theo mẫu `TestCartUsecase_Add_OwnAsset_ReturnsOwnAsset`.

## 4. Web

### 4.1 Dữ liệu — `lib/cart.ts`

- `useCart(enabled)`: TanStack Query, key `['cart', accountId]`, `GET /me/cart`.
- `useCartMutations()`: `add`, `remove`, `clear`. Sau mỗi thao tác, invalidate `['cart']`.
  `add` cập nhật giỏ ngay (optimistic) và hoàn lại nếu server báo lỗi.
- `inCart(cart, assetId)` cho nút "Đã trong giỏ".
- Khi một đơn chuyển sang trạng thái đã thanh toán, invalidate `['cart']` (cùng chỗ `lib/orders.ts` refetch đơn).

### 4.2 Thêm vào giỏ

- `AssetDetailsView`: nút phụ **"Thêm vào giỏ"** đặt dưới `CheckoutPanel`. Món đã có trong giỏ
  thì nút đổi thành **"Đã trong giỏ · Xem giỏ"**. Không hiện nút với món của mình hoặc món đã mua.
- `MarketplaceAssetCard`: nút icon giỏ nhỏ, có `aria-label`.
- Chưa đăng nhập: bấm nút thì mở màn đăng nhập (`/?v=login`), giống "Đăng nhập để mua".
- Lỗi `400` hiện bằng `ErrorBox` hoặc toast theo `errorMessage`.

### 4.3 Dropdown giỏ trong header — `DashboardHeader`

- Xoá dữ liệu mẫu, giá ETH, `×1968` USD, modal "Escrow checkout" giả và modal thành công giả.
- Badge hiện số món thật. Danh sách lấy từ `useCart`: ảnh bìa, tiêu đề, giá VND, nút xoá
  (giữ modal xác nhận xoá hiện có). Món không mua được thì làm mờ và ghi lý do.
- Footer có tổng VND của các món còn mua được và nút **"Xem giỏ & thanh toán"**, mở tab `cart`
  qua `requestOpen({ tab: 'cart' })`.
- Nút "Mua" trên từng dòng mở tab `cart` và chỉ chọn sẵn món đó (`requestOpen({ tab: 'cart', assetId })`).

### 4.4 Trang giỏ — tab `cart` trong `DashboardView` (`?v=dashboard&tab=cart`)

**Bước chọn**
- Mỗi món có checkbox. Ô "Chọn tất cả" chỉ chọn các món còn mua được; món không mua được thì
  checkbox bị tắt.
- Mặc định chọn tất cả món còn mua được. Khi mở từ nút "Mua" của một dòng thì chỉ chọn món đó.
- Lựa chọn chỉ nằm trong state của trang, không lưu server. Tải lại trang thì quay về mặc định.
- Thanh tóm tắt cố định ghi "Đã chọn N món · Tổng X ₫" kèm nút **"Thanh toán (N)"**, bị tắt khi N = 0.
- Có một dòng giải thích: "Mỗi dự án là một đơn ký quỹ riêng, bạn sẽ chuyển khoản lần lượt
  từng đơn."

**Bước thanh toán lần lượt** (bấm "Thanh toán (N)")
- Cột trái liệt kê N món đã chọn, mỗi món có trạng thái: *Chưa thanh toán*, *Đang thanh toán*,
  *Đã thanh toán*, *Bỏ qua*. Cột phải là `CheckoutPanel` (giữ nguyên component) của món đang làm.
- Đơn của món nào thì chỉ được tạo khi tới lượt món đó (người mua chọn phương thức trong
  `CheckoutPanel`). Nhờ vậy mã QR của các món sau không hết hạn trong lúc đang trả món đầu.
- Đơn của món hiện tại sang trạng thái đã thanh toán (`orderStep >= 1`) thì món đó được đánh dấu
  *Đã thanh toán*, rồi chuyển sang món kế tiếp. Có nút "Bỏ qua món này" và nút "Quay lại chọn".
- Trả xong cả N món thì hiện tóm tắt và link tới "Đơn của tôi" (`MyOrdersView`).
- Món đã có đơn đang chờ từ trước: `CheckoutPanel` tự mở lại đơn đó (logic `currentOrder` hiện có).

### 4.5 Test (Vitest + Testing Library)

- `lib/cart.test.ts`: tính tổng VND chỉ trên món còn mua được, và hàm `inCart`.
- `CartView.test.tsx`: mặc định chọn tất cả; món không mua được không tick được; mở với
  `assetId` thì chỉ món đó được chọn; tổng tiền và số N đúng; món đã thanh toán thì chuyển
  sang món kế.
- `DashboardHeader` cart: badge, xoá có xác nhận, không còn chữ ETH/USD.

## 5. Ngoài phạm vi

- Một mã QR cho cả giỏ (gộp đơn): cần sửa escrow-service và ADR mới.
- Giỏ cho khách chưa đăng nhập, gộp giỏ khi đăng nhập.
- Mobile: dùng lại API này, làm sau khi web được duyệt.
- Danh sách yêu thích, mã giảm giá.

## 6. Phase dự kiến (plan chi tiết viết sau khi spec được duyệt)

1. asset-service: migration, sqlc, usecase, handler, test. Gateway route.
2. Web `lib/cart.ts`, nút "Thêm vào giỏ", dropdown header thật.
3. Web tab `cart`: chọn nhiều và thanh toán lần lượt.
4. Kiểm tra cả luồng trên stack local (`make up-assets`), cập nhật HANDOVER asset-service và AGENTS web.

Dừng sau mỗi phase để owner duyệt.
