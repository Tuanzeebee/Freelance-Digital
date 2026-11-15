# Billing admin: quản lý gói, Credit, đối soát, cấu hình giá

- **Ngày:** 15/11/2026 · **Nhánh:** `feature/subscription` · **Owner duyệt thiết kế:** 15/11/2026 (chat)
- **Liên quan:** [ADR-048](../../decisions/048-subscription-ai-credits.md) (gói + Credit), [ADR-036](../../decisions/036-prova-admin-query.md) (Prova Admin, `admin_read`), [billing HANDOVER](../../../services/billing-service/HANDOVER.md), [admin HANDOVER](../../admin/HANDOVER.md).

## 1. Mục tiêu

Admin xem và vận hành phần gói Free/Plus/Pro + AI Credit ngay trong Prova Admin:

1. Nhìn tổng quan: bao nhiêu thuê bao mỗi gói, ai đang ân hạn / sắp hết hạn, doanh thu theo tháng và kênh.
2. Tra cứu thuê bao, hoá đơn; từ một dòng mở thẳng trang người dùng.
3. Xử lý tiền VietQR không khớp hoá đơn (hàng đợi đối soát, backend đã có).
4. Trên trang một người dùng: thấy gói + ví Credit, tặng/gia hạn gói, cộng/trừ Credit, tắt gia hạn.
5. SUPER_ADMIN đổi giá và quyền lợi gói, giá Credit của thao tác AI, có lịch sử thay đổi.

Thành công = mọi việc trên làm được từ web, mỗi thao tác ghi có lý do + audit, server tự kiểm quyền, không thao tác nào làm lệch kỳ hạn Stripe hay tiền đã thu.

## 2. Quyết định (owner chốt 15/11/2026)

| # | Quyết định |
|---|---|
| A1 | Phạm vi gồm cả 4 mảng: tổng quan + danh sách, đối soát, thao tác trên user, cấu hình giá & quyền lợi. |
| A2 | **Đổi giá chỉ áp dụng cho hoá đơn mới.** Hoá đơn đang mở giữ số tiền đã chốt. Stripe: giá mới sinh Stripe Price mới (lookup key theo giá, `provider/stripe.go` đã làm); thuê bao Stripe cũ giữ giá cũ tới khi huỷ. Màn hình nhắc admin phải báo trước cho người dùng; hệ thống không tự gửi thông báo. |
| A3 | **Quyền:** ADMIN xem, đối soát, tặng/gia hạn gói, cộng/trừ Credit, tắt gia hạn. Chỉ **SUPER_ADMIN** đổi giá/quyền lợi gói và thao tác AI. Không ai làm thao tác ghi cho chính tài khoản của mình. |
| A4 | Đọc số liệu bằng engine truy vấn admin có sẵn trên view `admin_read.billing_*` (không thêm API báo cáo). Ghi bằng endpoint mới `/billing/admin/*` trong billing-service. |

## 3. Backend (billing-service)

### 3.1 Migration `0005_admin_ops`

- `billing.subscriptions.rail` nhận thêm `'manual'` (gói admin tặng, không có hoá đơn). Hoá đơn không đổi: hoá đơn luôn là `vietqr`/`stripe`.
- Bảng audit mới, append-only:

```sql
CREATE TABLE billing.admin_audit (
    id         BIGSERIAL PRIMARY KEY,
    admin_id   UUID NOT NULL,
    action     TEXT NOT NULL CHECK (action IN ('grant_plan','extend_plan','adjust_credits','renew_off',
                                               'update_plan','update_ai_action')),
    account_id UUID,              -- NULL với update_plan / update_ai_action
    target     TEXT,              -- plan code hoặc ai action code
    before     JSONB,
    after      JSONB,
    reason     TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_admin_audit_account ON billing.admin_audit(account_id, created_at DESC);
CREATE INDEX idx_admin_audit_target  ON billing.admin_audit(action, created_at DESC);
```

- View `admin_read.billing_admin_audit` (mọi cột) + GRANT theo khuôn của admin HANDOVER §3. Down: xoá view, bảng, trả lại CHECK cũ của `rail` (`NOT VALID` nếu đã có dòng `manual`).

### 3.2 Endpoint

Mọi route dưới `/api/v1/billing/admin`, đã có `requireAdmin`. Route SUPER_ADMIN thêm `requireSuperAdmin` (role `SUPER_ADMIN` trong identity gateway ký). Lý do (`reason`) bắt buộc, 1–500 ký tự, với mọi thao tác ghi.

| Method + path | Quyền | Việc |
|---|---|---|
| `GET /accounts/:id` | ADMIN | Trạng thái gói + ví của một tài khoản: cùng shape `GET /billing/me` (dùng lại `AccountUsecase.Me`). |
| `POST /accounts/:id/grant` `{plan, days, reason}` | ADMIN | Tặng hoặc gia hạn gói (§3.3). |
| `POST /accounts/:id/credits` `{amount, reason}` | ADMIN | Cộng (dương) / trừ (âm) Credit (§3.4). |
| `POST /accounts/:id/renew-off` `{reason}` | ADMIN | Tắt gia hạn: dùng lại logic `SetRenew(false)` của người dùng, actor `admin`. Stripe: đặt huỷ cuối kỳ. |
| `GET /mismatches`, `POST /mismatches/:id/resolve` | ADMIN | Có sẵn, không đổi. |
| `GET /plans` | ADMIN | Mọi gói + mọi thao tác AI (kể cả đang tắt), số tài khoản đang ở mỗi gói, 50 dòng audit `update_plan`/`update_ai_action` gần nhất. |
| `PUT /plans/:code` `{price_vnd, intro_price_vnd, project_limit, period_credits, reason}` | SUPER_ADMIN | Đổi gói (§3.5). |
| `PUT /ai-actions/:code` `{short_cost, long_cost, long_threshold_chars, max_input_chars, enabled, reason}` | SUPER_ADMIN | Đổi giá Credit thao tác AI (§3.5). |

Mã lỗi: `400 VALIDATION_ERROR`, `400 CANNOT_ACT_ON_SELF`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 STRIPE_MANAGED` (gói do Stripe tính tiền), `409 PLAN_CONFLICT` (đang có gói khác loại), `409 INSUFFICIENT_CREDITS`, `409 NO_LIVE_PLAN`.

### 3.3 Tặng / gia hạn gói

Đầu vào: `plan ∈ {plus, pro}`, `days` 1–365. Trong một transaction, khoá account rồi gói đang sống:

| Gói đang sống | Kết quả |
|---|---|
| Không có | Tạo subscription `rail='manual'`, `renew=false`, kỳ `[now, now+days)`; ví reset về Credit của gói cho cùng kỳ (như kích hoạt thường); lịch sử `activated` actor `admin`; phát `billing.subscription.activated` (người dùng thấy dialog "Gói X đã kích hoạt") và `entitlement.changed`. Audit `grant_plan`. |
| Cùng gói, rail `vietqr` hoặc `manual` (active hoặc grace) | `current_period_end += days`, về `active`, xoá `grace_ends_at`/`reminded_at`. Kỳ mới phải kết thúc sau `now`, nếu không → 400. Ví **không** đổi (Credit theo kỳ đã trả; muốn bù thì cộng Credit riêng). Lịch sử `renewed` actor `admin`. Audit `extend_plan`. |
| Rail `stripe` có `stripe_subscription_id` | 409 `STRIPE_MANAGED`: Stripe tự tính kỳ, chen vào sẽ lệch. |
| Gói khác loại | 409 `PLAN_CONFLICT`. |

Gói `manual` sau đó sống như gói thường: hết kỳ → ân hạn 3 ngày → Free (sweep có sẵn). Không có nhắc gia hạn (sweep chỉ nhắc `vietqr`). Người dùng vẫn gia hạn hoặc nâng cấp được bằng VietQR (`kindAllowed`/`railAllowed` không chặn `manual`).

### 3.4 Cộng / trừ Credit

`amount` ≠ 0, |amount| ≤ 10.000. Khoá account rồi ví. `balance + amount < 0` → 409 `INSUFFICIENT_CREDITS` (không trừ phần đang giữ `held`). `balance += amount`, `period_granted = GREATEST(period_granted + amount, 0)`. Sổ Credit: `kind='adjust'`, `reason` = lý do admin nhập (người dùng thấy dòng này trong Lịch sử Credit; không ghi id admin). Audit `adjust_credits` có `before`/`after` số dư.

### 3.5 Đổi gói và thao tác AI

- **Gói:** Free giữ giá 0 và không có giá tháng đầu; chỉ đổi `project_limit` và `period_credits`. Plus/Pro: `price_vnd > 0`; `intro_price_vnd` chỉ Plus, `NULL` hoặc `0 < intro < price`. `project_limit` `NULL` = không giới hạn, hoặc > 0. `period_credits ≥ 0`.
- Khoá dòng plan `FOR UPDATE`, ghi, audit `update_plan` với `before`/`after`.
- **Giới hạn dự án đổi** → phát lại `billing.entitlement.changed` cho mọi tài khoản đang ở gói đó (Free = tài khoản không có gói sống), cùng transaction, qua outbox. asset/job-service đang giữ bản sao giới hạn từng tài khoản (ADR-048 §7) nên bắt buộc. `ponytail:` một transaction cho mọi tài khoản; tách lô khi số tài khoản lớn tới mức transaction dài.
- **Giá đổi:** chỉ hoá đơn mới (A2): `newInvoice` đã đọc giá lúc mở hoá đơn. Không đụng hoá đơn đang mở.
- **Credit mỗi kỳ đổi:** áp dụng từ kỳ (hoặc lần reset) sau; không cộng/trừ ví hiện tại.
- **Thao tác AI:** `short_cost > 0`, `long_cost ≥ short_cost`, `long_threshold_chars > 0`, `max_input_chars ≥ long_threshold_chars` (cùng CHECK của bảng), `enabled`. Audit `update_ai_action`. Báo giá và trừ Credit đọc bảng mỗi lần nên có hiệu lực ngay; lượt đang chạy giữ giá đã giữ.
- `AIAction.Enabled` đổi tag JSON thành `enabled` để admin thấy thao tác đang tắt (catalog công khai vốn chỉ trả thao tác đang bật).

## 4. Web

### 4.1 Prova Admin: nhóm sidebar mới "GÓI & CREDIT"

| Tab | Nội dung |
|---|---|
| `admin-billing` Tổng quan | Widget bằng `useAdminQueries` + `AdminChart`: KPI số thuê bao Plus/Pro đang hoạt động, số đang ân hạn, số sắp hết hạn trong 7 ngày; cột thuê bao đang sống theo gói × kênh; đường doanh thu hoá đơn đã trả theo tháng (tách VietQR/Stripe); đường lượt AI thành công theo tháng (`kind='commit'`). Không lưu như dashboard; ai muốn sửa thì dùng tab Truy vấn. |
| `admin-subscriptions` Thuê bao | `EntityListView` preset `billing_subscriptions`, chip: Đang hoạt động, Ân hạn, Hết hạn, VietQR, Stripe, Admin tặng. Bấm dòng mở trang người dùng (`account_id`). |
| `admin-invoices` Hoá đơn gói | Preset `billing_invoices`, tìm theo `number`, chip: Đã trả, Đang mở, Hết hạn, Đã huỷ (void). Bấm dòng mở trang người dùng. |
| `admin-mismatches` Đối soát | Danh sách `GET /billing/admin/mismatches` (cũ nhất trước): số tiền, mã giao dịch, lý do, người (nếu biết), lúc nhận. Nút "Đã xử lý" mở dialog ghi chú bắt buộc ("đã hoàn tiền qua …"). Badge số dòng chờ trên sidebar. 409 → "Admin khác vừa xử lý", tải lại. |
| `admin-plans` Cấu hình gói | Chỉ hiện khi session có role SUPER_ADMIN. Mỗi gói một form (giá, giá tháng đầu, giới hạn dự án, Credit mỗi kỳ), mỗi thao tác AI một form. "Xem thay đổi" mở dialog so sánh cũ → mới, số tài khoản bị ảnh hưởng, cảnh báo đổi giá phải báo trước cho người dùng, ô lý do bắt buộc. Bên dưới: lịch sử thay đổi (audit). |

Nhãn tiếng Việt cho dataset/cột `billing_*` trong `lib/adminQuery.ts`; `account_id` đã nằm trong `USER_ID_COLUMNS`.

### 4.2 Trang chi tiết người dùng

- Khối "Gói & Credit" dưới phần đầu trang (`GET /billing/admin/accounts/:id`): gói, trạng thái, kênh, kỳ kết thúc, tự gia hạn, số dư Credit / đã cấp trong kỳ, giới hạn dự án.
- Nút (ẩn với chính mình): "Tặng / gia hạn gói" (chọn Plus/Pro + số ngày, gợi ý 30), "Cộng / trừ Credit" (số nguyên có dấu), "Tắt gia hạn" (khi đang bật). Dialog nào cũng có ô lý do bắt buộc và hiện lỗi server bằng câu tiếng Việt theo mã lỗi §3.2.
- Thêm 2 tab dữ liệu: "Hoá đơn gói" (`billing_invoices`) và "Credit" (`billing_credit_usage`), lọc `account_id`.

### 4.3 Phía người dùng

`Rail` thêm `'manual'`. Dòng trạng thái gói `manual`: "Gói do Prova tặng, kết thúc ngày X. Muốn dùng tiếp thì gia hạn bằng VietQR."

## 5. Lỗi và trường hợp biên

- Hai admin cùng đối soát một dòng: người sau nhận 409 (đã có).
- Admin mở trang một id không có tài khoản billing: `Me` tạo tài khoản Free như mọi lối vào khác (ADR-048 Part A ruling); trang user chỉ mở từ danh sách người thật.
- Tặng gói cho tài khoản bị khoá: được phép (khoá là việc của user-service).
- Đổi `project_limit` xuống thấp hơn số dự án người dùng đang có: như hạ cấp (D12): chỉ chặn tạo mới.
- Hai SUPER_ADMIN cùng sửa một gói: khoá dòng nối tiếp hai lần ghi, cả hai vào audit; form tải lại sau khi lưu.

## 6. Test

- **Go, DB tạm (`scripts/go-test.sh billing-service`):**
  - Tặng khi chưa có gói tạo `manual` + ví + 2 event.
  - Gia hạn VietQR và `manual` kéo dài kỳ.
  - Gia hạn gói đang ân hạn đưa về `active`.
  - Stripe trả 409.
  - Khác gói trả 409.
  - Tự làm cho mình trả 400.
  - Trừ quá số dư trả 409.
  - Cộng Credit ghi sổ và audit.
  - Đổi `project_limit` phát entitlement cho đúng số tài khoản của gói.
  - Đổi giá không đụng hoá đơn đang mở.
  - Thao tác AI sai ràng buộc trả 400.
  - ADMIN gọi `PUT /plans` bị 403, SUPER_ADMIN được.
  - Migration up/down.
- **Web (Vitest):**
  - Sidebar có nhóm mới; tab Cấu hình chỉ có với SUPER_ADMIN.
  - Tổng quan gửi đúng truy vấn.
  - Đối soát: ghi chú bắt buộc, 409.
  - Khối Gói & Credit: các dialog gửi đúng body, ẩn nút với chính mình, map mã lỗi.
  - Form cấu hình: kiểm ràng buộc phía client, dialog so sánh.

## 7. Ngoài phạm vi

Xuất CSV, hoàn tiền tự động, tự gửi thông báo khi đổi giá, đổi `period_days`/slot thưởng KYC/Profile, thêm gói mới, app Flutter.
