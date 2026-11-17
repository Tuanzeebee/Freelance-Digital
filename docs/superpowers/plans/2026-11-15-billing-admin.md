# Billing admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner: native, no subagents; stop after each part for owner approval).

**Goal:** Prova Admin quản lý gói/Credit: tổng quan, danh sách, đối soát, thao tác trên user, cấu hình giá.
**Architecture:** Đọc qua engine admin trên `admin_read.billing_*`; ghi qua `/api/v1/billing/admin/*` mới trong billing-service (handler → usecase `AdminUsecase` → repository). Web thêm nhóm sidebar "GÓI & CREDIT" và khối "Gói & Credit" ở trang user.
**Tech Stack:** Go 1.26 + Fiber + pgx; Next.js 14 + TanStack Query + Vitest.
**Spec:** `docs/superpowers/specs/2026-11-15-billing-admin-design.md`

## Global Constraints

- Lý do bắt buộc 1–500 ký tự cho mọi thao tác ghi; không làm cho chính mình (`CANNOT_ACT_ON_SELF`).
- ADMIN cho mọi route `/billing/admin/*`; `PUT /plans/:code`, `PUT /ai-actions/:code` cần thêm `SUPER_ADMIN`.
- Error Go wrap `fmt.Errorf("X.Y: %w", err)`; thao tác nhiều bước trong một transaction; SQL tham số hoá.
- Test Go chạy `bash scripts/go-test.sh billing-service` (DB tạm), không dùng DB dev.
- Không thêm dependency.

## Review Focus

1. Tặng gói khi đang ân hạn: kỳ mới phải sau `now`, trạng thái về `active`.
2. Đổi `project_limit` của Free phát entitlement cho tài khoản không có gói sống, không phát cho tài khoản đang Plus/Pro.
3. Trừ Credit không được chạm phần `held`.
4. Gói `manual` đi qua sweep (ân hạn → Free) và không bị nhắc gia hạn.
5. Dialog web hiện đúng câu cho từng mã lỗi 409.

---

## Phần A: backend

### Task A1: migration 0005 + entity

- Create `services/billing-service/migrations/0005_admin_ops.{up,down}.sql` theo spec §3.1 (CHECK `subscriptions_rail_check` thêm `manual`; bảng `billing.admin_audit`; view + GRANT).
- `entity`: `RailManual = "manual"`; `AIAction.Enabled` tag `json:"enabled"`; struct `AuditEntry`.
- Test: `migrate_integration_test.go` thêm assert insert subscription `rail='manual'` được, và view `admin_read.billing_admin_audit` tồn tại.

### Task A2: repository

- `admin.go`: `InsertAudit(ctx, AuditEntry)`, `LockPlan(ctx, code)`, `UpdatePlan(ctx, Plan)`, `LockAIAction`, `UpdateAIAction`, `AllAIActions`, `PlanAccountCounts` (`map[code]int`, free = accounts không có gói sống), `PlanAccounts(ctx, code) []uuid.UUID`, `ExtendPeriod(ctx, id, end)`, `AdjustBalance(ctx, account, n)`, `RecentPlanAudit(ctx, limit)`.
- `InsertSubscription` nhận `Renew` từ struct (hiện hardcode `true`): đổi SQL dùng `s.Renew`, sửa caller `activate` đặt `Renew: true`.

### Task A3: usecase `AdminUsecase` (`admin_usecase.go`)

- `Grant(ctx, admin, acct, plan string, days int, reason) (Me, error)`, `AdjustCredits(ctx, admin, acct, amount int, reason)`, `RenewOff(ctx, admin, acct, reason)` (tách `SubscriptionUsecase.setRenew(ctx, acct, renew, actor, note)`), `Plans(ctx) (AdminPlans, error)`, `UpdatePlan(ctx, admin, code, PlanInput, reason) (Plan, int /*republished*/, error)`, `UpdateAIAction(ctx, admin, code, AIActionInput, reason)`.
- Lỗi mới: `ErrSelf`, `ErrStripeManaged`, `ErrPlanConflict`, `ErrInsufficientCredits`.
- Tests (`admin_integration_test.go`), tên `TestAdmin<Op>_<Scenario>_<Expected>`: mọi ca của spec §6 phía usecase.

### Task A4: handler + wiring

- `admin_handler.go`: các route spec §3.2; `requireSuperAdmin`; map lỗi.
- `main.go`: tạo `AdminUsecase`, gán `h.Admin`.
- Tests trong `handler_integration_test.go`: 403 ADMIN với `PUT /plans/plus`, 200 SUPER_ADMIN; `grant` 200 rồi `GET /accounts/:id` thấy gói; `CANNOT_ACT_ON_SELF`.
- HANDOVER billing: bảng API + bản đồ code + bẫy. Rebuild billing image (giữ whsec listener).

**Checkpoint A → owner duyệt.**

## Phần B: web

### Task B1: lib

- `lib/billing.ts`: `Rail` thêm `'manual'`; `lib/billingAdmin.ts`: `useAdminAccount(id)`, `grantPlan`, `adjustCredits`, `renewOff`, `useMismatches`, `resolveMismatch`, `useAdminPlans`, `updatePlan`, `updateAIAction`, `adminBillingError(err, lang)` (map mã lỗi → câu).
- `lib/adminQuery.ts`: nhãn dataset/cột `billing_*`, `ADMIN_LIST_PRESETS.subscriptions|invoices`.

### Task B2: tabs Prova Admin

- `admin/BillingAdminOverview.tsx`, `admin/MismatchQueueView.tsx`, `admin/PlanConfigView.tsx`; `AdminWorkspaceView` thêm nhóm + badge; danh sách thuê bao/hoá đơn bấm dòng → `openUser(account_id)`.
- Tests mỗi view + AdminWorkspaceView (nhóm mới, tab Cấu hình chỉ SUPER_ADMIN).

### Task B3: trang user + phía người dùng

- `admin/UserBillingPanel.tsx` (khối + 3 dialog), gắn vào `UserDetailView`; 2 tab mới.
- `BillingOverview.statusLine` cho `manual`.
- Tests: panel + dialog; UserDetailView test cập nhật tập dataset.
- typecheck, lint, vitest admin + billing; xem trên trình duyệt nếu đăng nhập được.

**Checkpoint B → owner duyệt.**
