# Giỏ hàng Marketplace — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner chọn native, không subagent). Dừng sau mỗi Phase để owner duyệt. Steps dùng checkbox (`- [ ]`).

**Goal:** Người mua thêm Asset vào giỏ (lưu server), tick một hoặc nhiều món rồi trả lần lượt từng món qua checkout VietQR hiện có.

**Architecture:** Bảng `cart_items` và API `/api/v1/me/cart` nằm trong asset-service: `CartRepository` (do `pgAssetRepository` cài) → `CartUsecase` → các route trên `AssetHandler`. Gateway chuyển `/me/cart*` tới asset-service. Web có hook `lib/cart.ts`, nút thêm vào giỏ, dropdown header dùng dữ liệu thật và tab `cart` để chọn rồi trả lần lượt bằng `CheckoutPanel`.

**Tech Stack:** Go 1.26 + Fiber v2 + sqlc 1.27 + pgx v5 · Next.js 14 + TanStack Query v5 + Vitest.

**Spec:** `docs/superpowers/specs/2026-11-13-marketplace-cart-design.md` · ADR-047.

## Global Constraints

- Không thêm dependency (Go và npm).
- escrow-service không đổi một dòng nào.
- Envelope chuẩn `{success, data, error, meta}`; error Go luôn wrap `fmt.Errorf("<pkg>.<Func>: %w", err)`.
- Identity chỉ lấy qua `goauth.IdentityFromContext` (HANDOVER asset-service, nguyên tắc 4).
- Tiền hiển thị VND (`formatVND`); giỏ không hiện ETH/USD/AVAX.
- Giới hạn 50 món mỗi giỏ. Mã lỗi: `ASSET_NOT_FOR_SALE`, `OWN_ASSET`, `ALREADY_OWNED`, `CART_FULL` (400), `NOT_FOUND` (404, mã có sẵn của service).
- Test Go chạy trong container (AppControl chặn `*.test.exe`):
  `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/<svc> -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...`
  (chạy từ gốc repo; integration test repository thêm `--network freelance-digital_default -e TEST_DATABASE_URL=postgres://freelance:freelance@postgres:5432/<testdb>?sslmode=disable`).
- sqlc: `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -w /src sqlc/sqlc:1.27.0 generate` (chạy trong `services/asset-service`).
- Web: `npm run typecheck && npm run lint && npx vitest run <file>` trong `apps/web`.
- Ghi file bằng Python thì dùng `newline=''` (repo có file CRLF).

## Review Focus

1. **Món đã có trong giỏ bị gỡ bán, bị đóng băng hoặc bị xoá mềm.** Danh sách vẫn trả món đó với `available=false` và lý do, không 404 cả giỏ. Test nằm ở Task 1 (`TestRepository_ListCart_KeepsDeletedAndFrozenRows`) và Task 2.
2. **Người mua vừa thanh toán xong.** Món phải rời giỏ ở lần đọc kế tiếp. Có test integration cho `GrantEntitlement` (Task 1). Web invalidate `['cart']` khi đơn đã thanh toán (Task 4).
3. **Đơn đã hoàn tiền (entitlement bị thu hồi).** Món không tự quay lại giỏ, và người mua thêm lại được. Test ở Task 2 (`HasEntitlement=false` sau khi revoke thì `Add` thành công).
4. **Bấm "Thêm vào giỏ" hai lần liền hoặc ở hai tab.** Kết quả idempotent: `200` và không có dòng trùng. Test ở Task 1 và Task 3.
5. **Trang thanh toán lần lượt khi món đang trả bị người bán gỡ bán giữa chừng.** `CheckoutPanel` báo lỗi của escrow, người mua vẫn bấm được "Bỏ qua món này" và không bị kẹt. Test ở Task 7.

---

# Phase 1 — Backend

### Task 1: Migration, sqlc, `CartRepository`

**Files:**
- Create: `services/asset-service/migrations/0010_cart_items.up.sql`, `0010_cart_items.down.sql`
- Create: `services/asset-service/internal/repository/queries/cart.sql`
- Create: `services/asset-service/internal/repository/cart_repository.go`
- Modify: `services/asset-service/internal/repository/queries/commerce.sql` (thêm `RemoveCartItemByGrant`)
- Modify: `services/asset-service/internal/repository/commerce_repository.go:33` (`GrantEntitlement`)
- Regenerate: `internal/repository/sqlcdb/*`
- Test: `services/asset-service/internal/repository/repository_integration_test.go`

**Interfaces:**
- Produces:
  ```go
  var ErrCartFull = errors.New("cart full")
  type CartRow struct {
      Asset   *entity.Asset // DeletedAt set when soft-deleted
      Frozen  bool
      Owned   bool          // active entitlement for the buyer
      AddedAt time.Time
  }
  type CartRepository interface {
      ListCart(ctx context.Context, buyerID uuid.UUID) ([]CartRow, error)            // newest first
      AddToCart(ctx context.Context, buyerID, assetID uuid.UUID, limit int) (added bool, err error) // ErrCartFull
      RemoveFromCart(ctx context.Context, buyerID, assetID uuid.UUID) error
      ClearCart(ctx context.Context, buyerID uuid.UUID) error
  }
  ```
  `*pgAssetRepository` cài interface này.

- [ ] **Step 1: Migration.** Bảng như spec §3.1: `cart_items(buyer_id uuid NOT NULL, asset_id uuid NOT NULL REFERENCES assets(id), added_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (buyer_id, asset_id))` cùng `cart_items_asset_id_idx`. File down là `DROP TABLE cart_items;`. Admin không đọc giỏ, nên không thêm view `admin_read`.
- [ ] **Step 2: Queries trong `cart.sql`.**
  - `ListCart :many`: `SELECT sqlc.embed(asset_rows), c.added_at, EXISTS(asset_freezes) AS frozen, EXISTS(entitlements … revoked_at IS NULL) AS owned FROM cart_items c JOIN asset_rows ON asset_rows.id = c.asset_id WHERE c.buyer_id = @buyer_id ORDER BY c.added_at DESC, c.asset_id`. Không lọc `deleted_at`, để món đã xoá vẫn hiện kèm lý do.
  - `AddCartItem :execrows`: `INSERT … SELECT @buyer_id, @asset_id WHERE (SELECT count(*) FROM cart_items WHERE buyer_id=@buyer_id) < @max_items ON CONFLICT DO NOTHING`.
  - `CartItemExists :one`, `RemoveCartItem :exec`, `ClearCart :exec`.
  - Trong `commerce.sql` thêm `RemoveCartItemByGrant :exec`, nhận `account_id` và `asset_id`.
  Chạy sqlc generate. Nếu sqlc 1.27 không nhận `sqlc.embed` trên view thì liệt kê cột `asset_rows.*` và đổi sang `AssetRow` bằng tay trong repository.
- [ ] **Step 3: Viết test integration trước** (skip khi thiếu `TEST_DATABASE_URL`, theo mẫu trong file):
  - `TestRepository_AddToCart_IdempotentAndLimited`: thêm lần 1 → `added=true`; thêm lại → `added=false, err=nil`; limit=1 với món thứ 2 → `ErrCartFull`.
  - `TestRepository_ListCart_KeepsDeletedAndFrozenRows`: một món đã `RemoveForViolation` trả `Asset.DeletedAt != nil`; một món đã `Freeze` trả `Frozen=true`; thứ tự mới nhất trước.
  - `TestRepository_GrantEntitlement_RemovesFromCart`: thêm vào giỏ, gọi `GrantEntitlement` → `ListCart` rỗng.
  - `TestRepository_RemoveAndClearCart`.
- [ ] **Step 4: Chạy test, phải FAIL** (chưa có repository).
- [ ] **Step 5: Cài `cart_repository.go`.** `AddToCart`: 0 dòng thêm được thì hỏi `CartItemExists`; có rồi thì `(false, nil)`, chưa có thì `ErrCartFull`. Thêm comment `// ponytail: count-then-insert is not serialized; two parallel adds can pass 50 by one, add an advisory lock if it matters.` Trong `GrantEntitlement`, khi `n > 0` thì gọi `q.RemoveCartItemByGrant` trong cùng `inTx`.
- [ ] **Step 6: Chạy test integration**, tất cả PASS. Chạy thêm `go vet ./...`.
- [ ] **Step 7: Commit** `feat(asset-service): add cart_items table and repository (ADR-047)`.

### Task 2: `CartUsecase`

**Files:**
- Create: `services/asset-service/internal/entity/cart.go`
- Create: `services/asset-service/internal/usecase/cart_usecase.go`
- Test: `services/asset-service/internal/usecase/cart_usecase_test.go` (thêm fake `CartRepository` trong file test này; dùng `fakeAssetRepo` có sẵn cho `GetByID`/`HasEntitlement`)

**Interfaces:**
- Consumes: `repository.CartRepository`, `repository.AssetRepository` (`GetByID`, `HasEntitlement`).
- Produces:
  ```go
  // entity
  type CartItem struct {
      AssetID           uuid.UUID `json:"asset_id"`
      Title             string    `json:"title"`
      Category          string    `json:"category"`
      AssetType         string    `json:"asset_type"`
      CoverImageID      *string   `json:"cover_image_id"` // first approved image
      SellerID          uuid.UUID `json:"seller_id"`
      PriceVND          *int64    `json:"price_vnd"`
      Available         bool      `json:"available"`
      UnavailableReason *string   `json:"unavailable_reason"` // DELETED|OWNED|FROZEN|UNLISTED
      AddedAt           time.Time `json:"added_at"`
  }
  // usecase
  const CartLimit = 50
  var ErrNotForSale, ErrOwnAsset, ErrAlreadyOwned error // + repository.ErrCartFull passes through
  func NewCartUsecase(assets repository.AssetRepository, cart repository.CartRepository) *CartUsecase
  func (u *CartUsecase) List(ctx, buyerID uuid.UUID) ([]entity.CartItem, error)          // never nil
  func (u *CartUsecase) Add(ctx, buyerID, assetID uuid.UUID) (added bool, err error)
  func (u *CartUsecase) Remove(ctx, buyerID, assetID uuid.UUID) error
  func (u *CartUsecase) Clear(ctx, buyerID uuid.UUID) error
  ```
  Kiểu của `CoverImageID` lấy theo kiểu của `PublicImage.ID` trong `entity`.

- [ ] **Step 1: Viết test trước:**
  - `TestCartUsecase_Add_Listed_Added`
  - `TestCartUsecase_Add_Twice_ReturnsFalseNoError`
  - `TestCartUsecase_Add_Unknown_ReturnsNotFound` (`errors.Is(err, repository.ErrNotFound)`)
  - `TestCartUsecase_Add_Unlisted_ReturnsNotForSale` (`SaleStatus="PAUSED"`)
  - `TestCartUsecase_Add_OwnAsset_ReturnsOwnAsset`
  - `TestCartUsecase_Add_Entitled_ReturnsAlreadyOwned`
  - `TestCartUsecase_Add_AfterRefund_Added` (`HasEntitlement=false`)
  - `TestCartUsecase_Add_Full_ReturnsCartFull` (fake trả `repository.ErrCartFull`; kiểm `limit == 50` được truyền xuống)
  - `TestCartUsecase_List_Reasons`: bảng 5 dòng. Đã xoá → `DELETED`. Owned → `OWNED`. Frozen → `FROZEN`. `PAUSED` → `UNLISTED`. `LISTED` → `available=true, reason=nil`. Món vừa xoá vừa owned → `DELETED` (thứ tự ưu tiên DELETED > OWNED > FROZEN > UNLISTED). Có ảnh approved thì `CoverImageID` = ảnh approved đầu tiên.
  - `TestCartUsecase_List_Empty_ReturnsEmptySlice` (`!= nil`)
- [ ] **Step 2: Chạy test, phải FAIL.**
- [ ] **Step 3: Cài code.** `Add` kiểm theo thứ tự: `GetByID` → owner → `SaleStatus == entity.SaleListed` → `HasEntitlement` → `cart.AddToCart(…, CartLimit)`. Mọi lỗi đều wrap `usecase.CartUsecase.<Func>`.
- [ ] **Step 4: Chạy test, PASS.** Coverage của `cart_usecase.go` ≥ 80% (`go test -cover -run Cart ./internal/usecase/`).
- [ ] **Step 5: Commit** `feat(asset-service): add cart usecase`.

### Task 3: Routes asset-service và gateway

**Files:**
- Create: `services/asset-service/internal/handler/cart_handler.go`
- Modify: `services/asset-service/internal/handler/asset_handler.go` (`Usecases.Cart`, routes trong `Register`, các case trong `fail`)
- Modify: `services/asset-service/main.go:124` (`Cart: usecase.NewCartUsecase(assetRepo, assetRepo)`)
- Modify: `services/asset-service/internal/handler/asset_handler_test.go` (`usecases()` thêm `Cart`)
- Test: `services/asset-service/internal/handler/cart_handler_test.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go` (sau dòng `/me/assets/*`)
- Test: `services/api-gateway/internal/proxy/proxy_test.go`

**Interfaces:**
- Consumes: `CartUsecase` (Task 2).
- Produces cho web:
  - `GET /api/v1/me/cart` → `{items: CartItem[]}`
  - `POST /api/v1/me/cart {asset_id}` → `201 {item_count}` khi thêm mới, `200 {item_count}` khi món đã có
  - `DELETE /api/v1/me/cart/:asset_id` → `200 {}`
  - `DELETE /api/v1/me/cart` → `200 {}`

- [ ] **Step 1: Viết test handler trước** (dùng `newApp`/`sign` có sẵn, fake cart repo đặt trong file test):
  - `TestCart_Unsigned_Unauthorized` (401 trên cả 4 route)
  - `TestCart_Add_BadID_ValidationError` (400 `VALIDATION_ERROR`)
  - `TestCart_Add_New_201_Then_Again_200`
  - `TestCart_Add_Errors_MapToCodes`: dạng bảng, `ErrNotForSale`→400 `ASSET_NOT_FOR_SALE`, `ErrOwnAsset`→400 `OWN_ASSET`, `ErrAlreadyOwned`→400 `ALREADY_OWNED`, `ErrCartFull`→400 `CART_FULL`, không tồn tại→404 `NOT_FOUND`
  - `TestCart_List_ReturnsItemsArray` (rỗng thì `"items":[]`)
  - Gateway: `TestProxy_MeCart_RequiresAuthAndRoutesToAsset` theo mẫu `/me/assets` trong `proxy_test.go`.
- [ ] **Step 2: Chạy test, phải FAIL.**
- [ ] **Step 3: Cài code.** Routes: `app.Get("/api/v1/me/cart", requireIdentity, read, h.cartList)`. Ba route ghi dùng `requireIdentity, h.rateLimit("cart", 60, time.Minute)`. Mọi role đã đăng nhập đều có giỏ, không kiểm role. Đặt `Cache-Control: no-store`. `item_count` lấy bằng `len(List)`, chấp nhận thêm một query đọc. Gateway: `api.All("/me/cart", cfg.RequireAuth, asset)` và `api.All("/me/cart/*", cfg.RequireAuth, asset)`, cập nhật comment danh sách route ở đầu `proxy.go`.
- [ ] **Step 4: Chạy toàn bộ test** asset-service và api-gateway, PASS. Chạy `go vet` và `gofmt -l` (file mới không có trong danh sách).
- [ ] **Step 5: Commit** `feat(asset-service): expose /me/cart` và `feat(api-gateway): route /me/cart to asset-service`.

**⏸ Dừng — owner duyệt Phase 1** (gửi kèm output test và một lượt curl trên stack local nếu đang chạy).

---

# Phase 2 — Web: dữ liệu, thêm vào giỏ, dropdown header

### Task 4: `lib/cart.ts`

**Files:**
- Create: `apps/web/lib/cart.ts`
- Modify: `apps/web/lib/orders.ts` (khi đơn sang đã thanh toán thì invalidate `['cart']`)
- Test: `apps/web/lib/cart.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type CartUnavailable = 'DELETED' | 'OWNED' | 'FROZEN' | 'UNLISTED';
  export interface CartItem { asset_id: string; title: string; category: string; asset_type: string;
    cover_image_id: string | null; seller_id: string; price_vnd: number | null;
    available: boolean; unavailable_reason: CartUnavailable | null; added_at: string }
  export const cartKeys: { all: readonly ['cart']; mine: (accountId: string) => readonly ['cart', string] };
  export function useCart(): UseQueryResult<CartItem[]>;           // enabled only with a session
  export function useCartMutations(): { add; remove; clear };      // useMutation each
  export function inCart(items: CartItem[] | undefined, assetId: string): boolean;
  export function cartTotalVnd(items: CartItem[]): number;         // available + priced only
  export function unavailableLabel(lang: Lang, r: CartUnavailable): string;
  ```
- [ ] **Step 1: Viết test trước:** `cartTotalVnd` bỏ qua món `available=false` và món `price_vnd=null`; `inCart` đúng/sai; `unavailableLabel('VN','UNLISTED')` = `'Người bán đã gỡ bán'` (nhãn VN của các lý do còn lại: DELETED `'Dự án đã bị gỡ'`, OWNED `'Bạn đã mua'`, FROZEN `'Đang tạm khoá do báo cáo vi phạm'`).
- [ ] **Step 2: FAIL. Step 3: Cài code** theo mẫu `useMyOrders`/`useOrderMutations`. `add` optimistic: chèn một mục tạm vào cache, `onError` hoàn lại, `onSettled` invalidate. Trong `lib/orders.ts`, khi poll `useOrder` thấy `orderStep(status) >= 1` thì invalidate `cartKeys.all`. Cài trong `pollInterval`/`select` hoặc trong `onSuccess` của query, chỗ nào ít đụng nhất.
- [ ] **Step 4: PASS + typecheck. Step 5: Commit** `feat(web): cart data hooks`.

### Task 5: Nút "Thêm vào giỏ"

**Files:**
- Create: `apps/web/app/components/marketplace/AddToCartButton.tsx`
- Modify: `apps/web/app/components/marketplace/AssetDetailsView.tsx:197-202` (dưới `CheckoutPanel`, chỉ hiện khi `!owner`)
- Modify: `apps/web/app/components/marketplace/MarketplaceAssetCard.tsx` (card đang là `<button>`: đổi phần bọc ngoài thành `div` relative, giữ nút mở card, thêm nút icon đặt cạnh, **không lồng button**)
- Test: `apps/web/app/components/marketplace/AddToCartButton.test.tsx`

**Interfaces:**
- Consumes: `useCart`, `useCartMutations`, `inCart` (Task 4); `requestOpen({ tab: 'cart' })`.
- Produces: `<AddToCartButton lang assetId variant="full" | "icon" />`.

- [ ] **Step 1: Viết test trước:** chưa đăng nhập thì là link `/?v=login`; món chưa trong giỏ, bấm → gọi `add` với `assetId`; món đã trong giỏ → hiện "Đã trong giỏ · Xem giỏ", bấm thì `requestOpen({tab:'cart'})`; server trả 400 `ALREADY_OWNED` → hiện `ErrorBox`; bản icon có `aria-label` "Thêm vào giỏ".
- [ ] **Step 2: FAIL. Step 3: Cài code.** Dùng `Button`, `ErrorBox`, `t` trong `./ui` và icon `ShoppingCart` của lucide. Bản icon trên card gọi `e.stopPropagation()`.
- [ ] **Step 4: PASS + test cũ của `AssetDetailsView.test.tsx`, `AssetMarketplaceView.test.tsx` vẫn xanh. Step 5: Commit** `feat(web): add-to-cart button on asset detail and card`.

### Task 6: Dropdown giỏ thật trong header

**Files:**
- Create: `apps/web/app/components/marketplace/CartDropdown.tsx` (tách khỏi `DashboardHeader`, file đó hiện >1000 dòng)
- Modify: `apps/web/app/components/workspace/DashboardHeader.tsx` (xoá `cartItems` mẫu, `isCheckoutModalOpen`, `isProcessingCheckout`, `checkoutSuccessModal`, khối JSX ~512–665 và ~860–1060 liên quan; render `<CartDropdown lang={lang} />` ở đúng vị trí cũ, giữ `id="header-cart-btn"`)
- Test: `apps/web/app/components/marketplace/CartDropdown.test.tsx`

**Interfaces:**
- Consumes: Task 4; `assetImageUrl` (`lib/assets.ts`); `formatVND`; `requestOpen`.

- [ ] **Step 1: Viết test trước:** badge = số món; giỏ rỗng → "Giỏ hàng của bạn đang trống"; xoá một món phải qua modal xác nhận rồi mới gọi `remove`; "Xoá tất cả" gọi `clear`; tổng chỉ cộng món còn mua được; món không mua được có class mờ và nhãn lý do; "Xem giỏ & thanh toán" → `requestOpen({tab:'cart'})`; "Mua" ở một dòng → `requestOpen({tab:'cart', assetId})`; trong DOM không có chữ `ETH` hay `USD`.
- [ ] **Step 2: FAIL. Step 3: Cài code.** Chuyển style, modal xác nhận và banner "đã xoá" có sẵn sang file mới; bỏ phần thanh toán giả. Chưa đăng nhập thì không render nút giỏ.
- [ ] **Step 4: PASS; `npm run typecheck`, `npm run lint`, `npm test` toàn bộ xanh. Step 5: Commit** `feat(web): real cart dropdown in header, drop mock checkout`.

**⏸ Dừng — owner duyệt Phase 2** (UAT: thêm/xoá trên local, dropdown thật).

---

# Phase 3 — Web: trang giỏ, chọn nhiều, trả lần lượt

### Task 7: Tab `cart`

**Files:**
- Create: `apps/web/app/components/marketplace/CartView.tsx`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` (state `cartPreselect`; trong `useOpenRequests`: `r.tab === 'cart'` → `setCartPreselect(r.assetId)`; render `CartView` khi `activeSidebar === 'cart'`, theo mẫu khối `MyOrdersView`)
- Test: `apps/web/app/components/marketplace/CartView.test.tsx`

**Interfaces:**
- Consumes: Task 4; `CheckoutPanel` (giữ nguyên); `useOrder`/`useMyOrders` + `orderStep`, `currentOrder` trong `lib/orders.ts`.
- Produces: `<CartView lang preselect?: string onOpenAsset(id) onOpenOrders() />`.

Trạng thái trong component: `phase: 'select' | 'pay'`, `selected: Set<string>`, `queue: string[]`, `cursor: number`, `skipped: Set<string>`. Trạng thái "đã thanh toán" của một món được suy ra từ `currentOrder(useMyOrders('buyer', assetId))` có `orderStep >= 1`, không lưu riêng.

- [ ] **Step 1: Viết test trước:**
  - Mặc định tick mọi món `available`; món không mua được thì checkbox `disabled`.
  - `preselect="a2"` → chỉ `a2` được tick.
  - "Chọn tất cả" bật/tắt chỉ tác động món còn mua được.
  - Thanh tóm tắt hiện "Đã chọn 2 món" và tổng `formatVND`; nút "Thanh toán (2)"; chọn 0 món thì nút `disabled`.
  - Có câu "Mỗi dự án là một đơn ký quỹ riêng, bạn sẽ chuyển khoản lần lượt từng đơn."
  - Bấm Thanh toán → cột phải render `CheckoutPanel` (mock) với `assetId` của món đầu; danh sách trái hiện "Đang thanh toán" cho món này.
  - Đơn của món đầu báo đã thanh toán (mock `useMyOrders`) → món đó hiện "Đã thanh toán", `CheckoutPanel` chuyển sang món 2.
  - "Bỏ qua món này" → món hiện "Bỏ qua", chuyển sang món kế.
  - Hết hàng đợi → tóm tắt "Đã thanh toán X/N" và nút "Xem đơn của tôi" gọi `onOpenOrders`.
  - "Quay lại chọn" → về `phase='select'`, giữ nguyên lựa chọn.
  - Giỏ rỗng → empty state có nút về Marketplace.
- [ ] **Step 2: FAIL. Step 3: Cài code** theo token trong `apps/web/DESIGN.md` và class của `CheckoutPanel` (`box`, `Chip`). Cột trái/phải xếp thành một cột trên mobile. `onOpenOrders` mở tab của `MyOrdersView`; tên tab lấy từ chỗ `DashboardView` render `MyOrdersView`.
- [ ] **Step 4: PASS; typecheck, lint, `npm test` toàn bộ xanh. Step 5: Commit** `feat(web): cart page with multi-select and pay one by one`.

**⏸ Dừng — owner duyệt Phase 3** (UAT: chọn 2 món, trả món 1 bằng "Giả lập đã thanh toán (dev)", tự sang món 2, món 1 rời giỏ).

---

# Phase 4 — Kiểm tra cả luồng và tài liệu

### Task 8: Kiểm tra trên stack local, cập nhật tài liệu

**Files:**
- Modify: `services/asset-service/HANDOVER.md` (bản đồ "sửa gì mở file nào": giỏ hàng; bẫy: `GrantEntitlement` xoá dòng khỏi giỏ)
- Modify: `apps/web/AGENTS.md` (dòng "Giỏ hàng (ADR-047)" trong Quy tắc đã chốt)
- Modify: `docs/decisions/047-marketplace-cart.md` (giữ Proposed; owner đổi sang Accepted)
- Modify: `CLAUDE.md` và `AGENTS.md` gốc: thêm một dòng ở mục asset-service nếu owner đồng ý

- [ ] **Step 1:** `make up-assets`, rồi chạy `make migrate-up` hoặc khởi động lại asset-service; kiểm `\d cart_items` qua `localhost:5433`.
- [ ] **Step 2:** Dùng Playwright MCP trên `npm run dev`, đăng nhập Privy bằng tài khoản thật của owner (seed bằng `make seed-deliveries`; không dùng mật khẩu). Thêm 2 món → dropdown hiện 2 → tab giỏ → Thanh toán (2) → "Giả lập đã thanh toán (dev)" → tự sang món 2 → món 1 biến khỏi giỏ. Chụp màn hình để vào báo cáo.
- [ ] **Step 3:** Cập nhật các tài liệu ở trên; chạy `graphify update .`.
- [ ] **Step 4: Commit** `docs(asset-service): cart handover notes (ADR-047)` và `chore(graphify): refresh graph`.

**⏸ Dừng — owner nghiệm thu, chọn push/PR.**
