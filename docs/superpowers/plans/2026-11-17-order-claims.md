# Báo vấn đề đơn hàng + khiếu nại sau hoàn tất — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (owner chose native execution, no subagents). Steps use checkbox (`- [ ]`) syntax for tracking. **Stop after each phase (P1–P4) for owner approval.**

**Goal:** Người mua báo vấn đề kèm bằng chứng ngay trong form, và vẫn khiếu nại được trong 14 ngày sau khi đã xác nhận hoàn tất (hoàn tối đa phần holdback 10%).

**Architecture:** escrow-service thêm `post_release_claims` và `POST /orders/:id/claims`, phát `escrow.claim_opened`. dispute-service mở case kind `post_release` chạy quy trình case có sẵn, staff quyết số tiền (luôn four-eyes), `dispute.resolved` mang `amount`. escrow clawback từ holdback và tạo refund. Web gom hai giai đoạn vào trang chi tiết đơn, form dùng chung tự upload bằng chứng sau khi case xuất hiện.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate, RabbitMQ outbox; Next.js 14 + TanStack Query + Vitest; E2E Python trên stack p3e2e.

**Spec:** `docs/superpowers/specs/2026-11-17-order-claims-design.md`

## Global Constraints

- Đọc `services/escrow-service/HANDOVER.md` và `services/dispute-service/HANDOVER.md` trước khi sửa từng service.
- `POST_RELEASE_CLAIM_DAYS` = 14 (`// DECISION-Q7`), tính từ `orders.completed_at`; chỉ rail `FIAT_QR`.
- Tiền hoàn sau hoàn tất chỉ từ holdback còn lại; reserve luôn 0 cho nhánh này.
- Tiền: `NUMERIC(78,0)` + `*big.Int`, JSON là chuỗi số nguyên; không float.
- Mọi đổi trạng thái case qua `transition()`; `case_events`/`decisions` append-only; chữ ký EIP-712 dùng struct có sẵn (không đổi domain `version`).
- Error Go luôn wrap `fmt.Errorf("pkg.Func: %w", err)`; không log mô tả, tên file, email của người dùng.
- Migration mới: escrow `0018_post_release_claims`, dispute `0010_post_release`; có file `.down.sql`.
- Test Go chạy bằng `scripts/go-test.sh <service> ./... -race -cover` (AppControl chặn test binary trên host); usecase coverage ≥ 80%; tên test `TestUsecaseName_Scenario_ExpectedResult`.
- Không thêm dependency. Web: chữ hai ngôn ngữ qua `t(lang, vi, en)`, đọc `apps/web/DESIGN.md`, UI work gọi skill `frontend-design` + `impeccable`.
- Commit Conventional Commits, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; sau code chạy `graphify update .` và commit `chore(graphify): ...`.

## Review Focus

1. Claim mở cùng lúc `ReleaseDueHoldbacks` nhả holdback: hai bên khoá order rồi holdback, chỉ một thắng (claim thấy `RELEASED` → 409 `NO_HOLDBACK`, hoặc release thấy claim `OPEN` → bỏ qua). Test ở Task 3.
2. Holdback đã bị clawback một phần (violation) trước khi claim: `max_amount` = phần còn lại, không phải 10% gốc. Test ở Task 2.
3. `dispute.resolved` của case `post_release` đến lần hai sau khi claim `UPHELD`: không tạo refund thứ hai. Test ở Task 3.
4. Staff quyết `amount` > `max_amount` → 400; holdback giảm giữa lúc quyết và lúc áp → escrow kẹp theo holdback còn lại. Test ở Task 6 và Task 3.
5. Trang đơn cũ (đơn đã hết 14 ngày hoặc đã có claim) bấm gửi → lỗi 409 hiện câu dễ hiểu, không phải "lỗi không xác định". Test ở Task 8 và Task 10.

---

## P1 — escrow-service

### Task 1: Migration 0018 + repository cho claim

**Files:**
- Create: `services/escrow-service/migrations/0018_post_release_claims.up.sql`, `.down.sql`
- Create: `services/escrow-service/internal/repository/claims.go`
- Modify: `services/escrow-service/internal/entity/order.go` (thêm `PostReleaseClaim`)
- Modify: `services/escrow-service/internal/repository/violation.go:47` (`HoldbackPinned`)
- Test: `services/escrow-service/internal/repository/store_integration_test.go`

**Interfaces:**
- Produces:
  - `entity.PostReleaseClaim{OrderID uuid.UUID; Currency entity.Currency; RequestedAmount, ApprovedAmount *big.Int; Category, Reason, Status string; CaseID *uuid.UUID; CreatedAt time.Time; ResolvedAt *time.Time}`; consts `ClaimOpen="OPEN"`, `ClaimUpheld="UPHELD"`, `ClaimRejected="REJECTED"`, `ClaimWithdrawn="WITHDRAWN"`.
  - `(*Tx) InsertClaim(ctx, *entity.PostReleaseClaim) error` → `ErrDuplicate` khi trùng PK.
  - `(*Tx) LockClaim(ctx, orderID uuid.UUID) (*entity.PostReleaseClaim, error)` → `ErrNotFound`.
  - `(*Tx) SaveClaim(ctx, *entity.PostReleaseClaim) error`.
  - `(*Store) Claim(ctx, orderID uuid.UUID) (*entity.PostReleaseClaim, error)` (đọc, không khoá).
  - `HoldbackPinned` trả `true` thêm khi có claim `OPEN`.

- [ ] **Step 1:** Viết migration: bảng `escrow.post_release_claims` đúng spec §5 (CHECK `requested_amount > 0`, `approved_amount >= 0`, status IN 4 giá trị, `currency IN ('VND','AVAX_WEI')`), index `(status)`; thay CHECK `refunds_reason_check` thêm `'post_release_claim'` (chép danh sách hiện tại từ `0003_payouts.up.sql:67`); `CREATE OR REPLACE VIEW admin_read.post_release_claims` + `GRANT SELECT ... TO admin_reader` theo mẫu `0012_admin_read.up.sql`. Down xoá view, bảng, trả CHECK cũ.
- [ ] **Step 2:** Viết test integration `TestClaimRepo_InsertTwice_ReturnsDuplicate`, `TestClaimRepo_OpenClaim_PinsHoldback` (insert claim OPEN → `HoldbackPinned` true; Save status REJECTED → false).
- [ ] **Step 3:** Chạy `scripts/go-test.sh escrow-service ./internal/repository/ -run ClaimRepo` → FAIL (chưa có hàm).
- [ ] **Step 4:** Viết entity + `claims.go` + sửa `HoldbackPinned` thành `EXISTS(violation clawback_pending) OR EXISTS(claim OPEN)`.
- [ ] **Step 5:** Chạy lại → PASS; chạy cả `./internal/repository/` → PASS.
- [ ] **Step 6:** Commit `feat(escrow-service): post_release_claims table and repository`.

### Task 2: `POST /orders/:id/claims` và 409 `USE_POST_RELEASE_CLAIM`

**Files:**
- Create: `services/escrow-service/internal/usecase/claim_usecase.go`
- Modify: `internal/usecase/errors.go`, `internal/usecase/settle_usecase.go:76` (`Dispute`), `internal/config/config.go`, `main.go` (wiring), `internal/handler/handler.go` (route + error map ~125–165), `api/openapi.yaml`
- Test: `internal/usecase/claim_integration_test.go`, `internal/handler/handler_test.go`

**Interfaces:**
- Consumes: Task 1 repository.
- Produces:
  - `config.Config.PostReleaseClaimDays int` (env `POST_RELEASE_CLAIM_DAYS`, mặc định 14, > 0).
  - `usecase.ClaimInput{Category, Reason string; RequestedAmount *big.Int}`.
  - `(*SettleUsecase) OpenClaim(ctx, buyer Viewer, id uuid.UUID, in ClaimInput) (*entity.Order, error)`; `NewSettleUsecase(store, reserveBps, claimDays int)`.
  - Errors: `ErrClaimWindowOver` → 409 `CLAIM_WINDOW_OVER`; `ErrNoHoldback` → 409 `NO_HOLDBACK`; `ErrAlreadyClaimed` → 409 `ALREADY_CLAIMED`; `ErrUsePostReleaseClaim` → 409 `USE_POST_RELEASE_CLAIM`.
  - Topic `TopicEscrowClaimOpened = "escrow.claim_opened"`, payload `escrowClaimOpened{orderEvent; RequestedAmount, MaxAmount, Category, Reason string}` (json `requested_amount`, `max_amount`, `category`, `reason`; `orderEvent` đã có order/buyer/seller/asset/currency).
  - Route `api.Post("/orders/:id/claims", requireIdentity, write, h.claimOrder)` body `{category, reason, requested_amount}` (string), trả order JSON 201.

- [ ] **Step 1: Viết test fail** trong `claim_integration_test.go` (dùng helper tạo đơn đã hoàn tất có sẵn trong `integration_test.go`):
  - `TestOpenClaim_CompletedWithinWindow_OpensAndEnqueues`: claim OPEN, `requested_amount` đúng, outbox có `escrow.claim_opened` với `max_amount` = holdback còn lại, hash chain có note.
  - `TestOpenClaim_AfterFourteenDays_ReturnsWindowOver` (đồng hồ = `completed_at + 14d + 1s`).
  - `TestOpenClaim_HoldbackReleased_ReturnsNoHoldback`; `TestOpenClaim_HoldbackPinnedByViolation_ReturnsNoHoldback`.
  - `TestOpenClaim_Twice_ReturnsAlreadyClaimed` (kể cả khi claim đầu đã REJECTED).
  - `TestOpenClaim_AmountAboveRemaining_ReturnsValidation`; `TestOpenClaim_PartlyClawedHoldback_MaxIsRemaining` (clawback trước 50%: requested = remaining+1 → 400, = remaining → OK).
  - `TestOpenClaim_NotBuyer_ReturnsNotFound`; `TestOpenClaim_WalletRail_ReturnsInvalidState`; `TestOpenClaim_ClaimWindowOrder_ReturnsInvalidState`.
  - `TestDispute_CompletedWithinClaimDays_ReturnsUsePostReleaseClaim`.
- [ ] **Step 2:** Chạy `scripts/go-test.sh escrow-service ./internal/usecase/ -run 'OpenClaim|Dispute_Completed'` → FAIL.
- [ ] **Step 3:** Implement `OpenClaim`: validate reason 10–2000 rune + category (`disputeCategories`) + amount > 0 trước tx; trong `onOrder`: buyer (`ErrNotFound`), `COMPLETED ∧ FIAT_QR` (`ErrInvalidState`), `now < CompletedAt + claimDays` (`ErrClaimWindowOver`), `LockHoldback` ∧ `HELD` ∧ `Amount > 0` ∧ không pinned (`ErrNoHoldback`), `requested ≤ h.Amount` (`ErrValidation`), `InsertClaim` (`ErrDuplicate` → `ErrAlreadyClaimed`), `appendNote`, `enqueue`. Trong `Dispute`: đơn `COMPLETED` và `now < CompletedAt + claimDays` → `ErrUsePostReleaseClaim` (trước `ErrInvalidState`).
- [ ] **Step 4:** Handler `claimOrder` (`requested_amount` qua `big.Int.SetString(_,10)`, sai → 400) + map 4 lỗi + openapi. Test `TestClaimOrder_BadAmount_Returns400`.
- [ ] **Step 5:** Chạy usecase + handler tests → PASS.
- [ ] **Step 6:** Commit `feat(escrow-service): open a post-release claim on a completed order`.

### Task 3: Giữ holdback và áp kết quả case `post_release`

**Files:**
- Modify: `internal/usecase/settle_usecase.go:159-210` (`disputeEvent`, `ApplyDisputeResolved`, `ApplyDisputeWithdrawn`), `internal/usecase/payout_usecase.go:392` (`clawback`)
- Test: `internal/usecase/claim_integration_test.go`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces: `disputeEvent` thêm `Kind string` (json `kind`), `Amount string` (json `amount`); hằng `KindPostRelease = "post_release"`; `clawback(ctx, tx, o, paymentID, amount *big.Int, reason string)` (caller cũ truyền `"clawback"`).

- [ ] **Step 1: Viết test fail:**
  - `TestReleaseDueHoldbacks_OpenClaim_SkipsUntilClosed`: claim OPEN qua ngày nhả → holdback vẫn HELD; claim REJECTED → lần chạy sau nhả.
  - `TestApplyDisputeResolved_PostReleaseFavorBuyer_RefundsFromHoldbackOnly`: amount 50% holdback → refund `post_release_claim` đúng số, holdback còn 50%, ledger không đụng `reserve_fund`, claim UPHELD + `approved_amount`, đơn vẫn COMPLETED, quyền tải còn.
  - `TestApplyDisputeResolved_PostReleaseAmountAboveHoldback_Clamps`.
  - `TestApplyDisputeResolved_PostReleaseFavorSeller_Rejects`; `TestApplyDisputeWithdrawn_PostRelease_Withdraws`.
  - `TestApplyDisputeResolved_PostReleaseTwice_OneRefund`.
  - `TestOpenClaimVsRelease_Concurrent_OneWins` (hai goroutine; đúng một: claim OPEN hoặc holdback RELEASED).
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Implement: `e.Kind == KindPostRelease` → `onOrder` → `LockClaim`; không OPEN → nil; favor_buyer ∧ amount > 0 → `clawback(min(amount, h.Amount), "post_release_claim")`, UPHELD; còn lại REJECTED; withdrawn → WITHDRAWN; set `resolved_at`, `appendNote`, không `transition`. `ReleaseDueHoldbacks` không đổi (đã gọi `HoldbackPinned`).
- [ ] **Step 4:** `scripts/go-test.sh escrow-service ./... -race -cover` → PASS, usecase ≥ 80%.
- [ ] **Step 5:** Commit `feat(escrow-service): hold and settle holdback for post-release claims`.

### Task 4: Đơn hàng trả `post_release`

**Files:**
- Modify: `internal/usecase/read_usecase.go` (`OrderView`), `internal/handler/handler.go:176-235` (`orderJSON`, `toJSON`), `api/openapi.yaml`
- Test: `internal/usecase/read_integration_test.go`

**Interfaces:**
- Produces: JSON `post_release` (chỉ buyer; `null` cho người khác và đơn chưa COMPLETED):
  `{available bool, deadline RFC3339, claim_days int, max_amount string, claim: {status, requested_amount, approved_amount|null, created_at} | null}`. `available` = FIAT_QR ∧ trong hạn ∧ holdback HELD còn > 0 ∧ không pinned ∧ chưa có claim.

- [ ] **Step 1:** Test `TestOrderView_CompletedBuyer_HasPostRelease`, `TestOrderView_Seller_NoPostRelease`, `TestOrderView_AfterClaim_ShowsClaimNotAvailable`.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(escrow-service): show post-release claim rights on the buyer's order`.

**🛑 Checkpoint P1:** báo owner số test, coverage, diff stat; chờ duyệt.

---

## P2 — dispute-service + notification-service

### Task 5: Migration 0010 + entity

**Files:**
- Create: `services/dispute-service/migrations/0010_post_release.up.sql`, `.down.sql`
- Modify: `internal/entity/case.go`, `internal/repository/store.go` (cột case + decision)
- Test: `internal/repository/*_integration_test.go`

**Interfaces:**
- Produces: `entity.KindPostRelease Kind = "post_release"`; `Case.MaxAmount`, `Case.ProposedAmount`, `Decision.Amount` (`*big.Int`, nil = theo outcome như cũ).
- Migration: `cases.kind` CHECK thêm `post_release`; `cases.max_amount NUMERIC(78,0) NULL` + CHECK `(kind = 'post_release') = (max_amount IS NOT NULL)` và `amount <= max_amount`; `cases.proposed_amount NUMERIC(78,0) NULL`; `decisions.amount NUMERIC(78,0) NULL CHECK (amount >= 0)`; tạo lại `one_open_dispute_per_order` gồm `post_release`. Kiểm các view `admin_read`/`research_dataset` liệt kê cột (`grep -n "VIEW" migrations/*.up.sql`) và cập nhật nếu cần.

- [ ] **Step 1:** Test `TestCaseRepo_PostReleaseWithoutMax_Rejected`, `TestCaseRepo_TwoOpenCasesSameOrder_Rejected`.
- [ ] **Step 2:** FAIL → **Step 3:** migration + entity + scan/insert → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(dispute-service): post_release case kind and decision amount`.

### Task 6: Mở case từ `escrow.claim_opened` và quyết số tiền

**Files:**
- Modify: `internal/usecase/case_usecase.go` (`OpenFromClaim`, `toAnalysis`), `internal/usecase/state.go` (cạnh tới `IN_REVIEW` cho post_release), `internal/usecase/staff_usecase.go` (`needsFourEyes`, `DecideSigned`, `ApproveSigned`), `internal/usecase/signature_usecase.go` (`signedAmount`, `DecisionTypedData`), `internal/usecase/appeal_usecase.go`, `internal/usecase/events.go`, `internal/queue/consumer.go`, `internal/handler/handler.go`, `api/openapi.yaml`
- Test: `internal/usecase/post_release_integration_test.go`

**Interfaces:**
- Consumes: Task 5; payload `escrow.claim_opened` (Task 2).
- Produces:
  - `(*CaseUsecase) OpenFromClaim(ctx, payload []byte) error`: idempotent theo `order_id` + kind; `Amount` = requested, `MaxAmount` = max, `AWAITING_SELLER`, hạn `RESPONSE_WINDOW`, enqueue `dispute.opened`.
  - `DecideSigned(ctx, v, caseNo, outcome, rationale string, amount *big.Int, sig *Signed)` (và `Decide`). post_release: favor_buyer cần `1 ≤ amount ≤ MaxAmount`, favor_seller cần amount nil/0, sai → `ErrValidation`; kind khác: amount phải nil.
  - `DecisionTypedData(ctx, v, caseNo, action, outcome string, amount *big.Int)`; handler đọc `?amount=`.
  - `signedAmount(c, outcome, amount)`: post_release → amount (0 khi favor_seller); kind khác như cũ.
  - `caseMessage.Amount string` (json `amount,omitempty`), điền ở cả ba chỗ publish `dispute.resolved` (`close`, `closeByAgreement`, `appeal_usecase.go:186`) qua `resolvedAmount(c *entity.Case, d *entity.Decision) string`: `d.Amount` nếu có; favor_buyer không có amount → `c.Amount`; favor_seller → `"0"`.
  - Handler decide body thêm `amount` (string, optional); case view thêm `max_amount`, `proposed_amount`.

- [ ] **Step 1: Viết test fail:**
  - `TestOpenFromClaim_Payload_OpensAwaitingSeller`; `TestOpenFromClaim_Redelivered_OneCase`.
  - `TestPostRelease_SellerAcceptsRefund_ResolvedWithRequestedAmount`.
  - `TestPostRelease_SellerSilent_GoesToReviewWithoutAnalysis` (không có outbox `dispute.analysis_requested`).
  - `TestPostRelease_ModeratorSmallAmount_StillNeedsSecondAdmin` (moderator → 403; admin → AWAITING_APPROVAL với `proposed_amount`; admin khác approve → decision.amount = proposed).
  - `TestPostRelease_AmountAboveMax_Returns400`; `TestPostRelease_FavorSellerWithAmount_Returns400`.
  - `TestPostRelease_SignedDecision_AmountInTypedData` (signature required; chữ ký với amount khác → từ chối).
  - `TestPostRelease_Closed_ResolvedCarriesKindAndAmount`; `TestOrderDispute_Closed_ResolvedAmountUnchanged` (hồi quy).
  - `TestBuyerHistory_CountsPostRelease`.
- [ ] **Step 2:** `scripts/go-test.sh dispute-service ./internal/usecase/ -run 'PostRelease|OpenFromClaim|BuyerHistory'` → FAIL.
- [ ] **Step 3:** Implement; `toAnalysis` với post_release chuyển thẳng `IN_REVIEW` (hạn `REVIEW_SLA`, không `requestAnalysis`); `needsFourEyes` true cho post_release; Approve chép `ProposedAmount` vào `Decision.Amount`; consumer bind `escrow.claim_opened` trên `EscrowQueue`.
- [ ] **Step 4:** `scripts/go-test.sh dispute-service ./... -race -cover` → PASS, usecase ≥ 80%.
- [ ] **Step 5:** Commit `feat(dispute-service): post-release cases with a staff-set refund amount`.

### Task 7: Thông báo cho case `post_release`

**Files:**
- Modify: `services/notification-service/internal/usecase/build_dispute.go`
- Test: `services/notification-service/internal/usecase/build_dispute_test.go`

**Interfaces:**
- Produces: copy riêng khi `kind = post_release` cho `dispute.opened`/`escalated`/`decided`/`resolved`, ví dụ seller: "Người mua báo lỗi sau mua cho vụ {case_no}"; buyer resolved favor_buyer: "Khiếu nại sau mua {case_no} được chấp nhận, tiền hoàn đang được xử lý". Chỉ mã vụ + enum (ADR-051 D2), không đưa `amount`.

- [ ] **Step 1:** Test `TestBuildDispute_PostReleaseOpened_SellerCopy`, `TestBuildDispute_PostReleaseResolved_BuyerCopy`; kind khác giữ copy cũ.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** `scripts/go-test.sh notification-service ./internal/usecase/` PASS.
- [ ] **Step 5:** Commit `feat(notification-service): post-release claim notifications`.

**🛑 Checkpoint P2.**

---

## P3 — web (`apps/web`)

### Task 8: Lib: kiểu, mutation, upload sau khi mở

**Files:**
- Modify: `apps/web/lib/orders.ts`, `apps/web/lib/cases.ts`, `apps/web/lib/disputes.ts`
- Test: `apps/web/lib/orders.test.ts`, `apps/web/lib/cases.test.ts`, `apps/web/lib/disputes.test.ts`

**Interfaces:**
- Produces:
  - `interface PostRelease { available: boolean; deadline: string; claim_days: number; max_amount: string; claim: { status: 'OPEN'|'UPHELD'|'REJECTED'|'WITHDRAWN'; requested_amount: string; approved_amount: string | null; created_at: string } | null }`; `Order.post_release: PostRelease | null`.
  - `useOrderMutations().claim`: `{ id, category: DisputeCategory, reason, requestedAmount: string }` → `POST /orders/:id/claims`.
  - `EVIDENCE_ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.mp4,.webm,.mov,.pdf,.txt,.log,.zip'`, `EVIDENCE_MAX_FILES = 10`, `EVIDENCE_MAX_BYTES = 50 << 20`, `checkEvidenceFiles(files: File[]): 'too_many' | 'too_big' | 'type' | null`.
  - `type UploadStatus = 'waiting' | 'uploading' | 'done' | 'failed'`; `uploadAfterOpen(orderId: string, files: File[], onStatus: (i: number, s: UploadStatus) => void, opts?: { findCase?: (orderId: string) => Promise<string | undefined>; tries?: number; waitMs?: number }): Promise<{ caseNo?: string; failed: number }>` — hỏi case mỗi `waitMs` (1000) tối đa `tries` (20), rồi `uploadEvidenceFile` tuần tự; một file lỗi không dừng file sau.
  - `disputes.ts`: `decide` thêm `amount?: string`; `StaffCase.max_amount?`, `proposed_amount?`; kind `'post_release'`.
  - Thông điệp tiếng Việt/Anh cho `CLAIM_WINDOW_OVER`, `NO_HOLDBACK`, `ALREADY_CLAIMED`, `USE_POST_RELEASE_CLAIM` trong mapping lỗi hiện có.

- [ ] **Step 1:** Test: `checkEvidenceFiles` (11 file, 51 MB, `.exe`); `uploadAfterOpen` (case xuất hiện ở lần hỏi thứ 3 → 2 file upload → `failed 0`; không có case → `caseNo` undefined, `failed = n`; một file lỗi → `failed 1`, file sau vẫn chạy); `claim` gửi `requested_amount` dạng chuỗi; mapping 4 mã 409.
- [ ] **Step 2:** `npx vitest run lib/orders.test.ts lib/cases.test.ts lib/disputes.test.ts` → FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(web): claim mutation and evidence upload after a case opens`.

### Task 9: Form "Báo vấn đề" có bằng chứng và số tiền

**Files:**
- Modify: `apps/web/app/components/marketplace/DisputeForm.tsx`
- Test: `apps/web/app/components/marketplace/DisputeForm.test.tsx`

**Interfaces:**
- Consumes: Task 8.
- Produces: `DisputeDraft = { category: DisputeCategory; reason: string; files: File[]; requestedAmount?: string }`; prop `claim?: { maxAmount: string; currency: string }` (có → ô số tiền, mặc định max, 1 ≤ x ≤ max); prop `progress?: Record<number, UploadStatus>` hiện trạng thái từng file.

- [ ] **Step 0:** Gọi skill `frontend-design` + `impeccable`; đọc `apps/web/DESIGN.md`.
- [ ] **Step 1:** Test: chọn file hiện tên + thumbnail ảnh + nút bỏ; sai đuôi / quá 50 MB / quá 10 → thông báo, không thêm; không file vẫn gửi được; chế độ claim: 0 hoặc > max → nút Gửi tắt; `onSubmit` nhận `files` và `requestedAmount`; placeholder mô tả gợi ý bước tái hiện.
- [ ] **Step 2:** FAIL → **Step 3:** implement (`<input type="file" multiple accept={EVIDENCE_ACCEPT}>` + vùng kéo thả; `URL.createObjectURL` cho thumbnail, revoke khi bỏ/unmount) → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(web): attach evidence and a refund amount in the problem report form`.

### Task 10: Trang chi tiết đơn hai giai đoạn, panel thanh toán gọn lại

**Files:**
- Modify: `apps/web/app/components/marketplace/OrderEscrowDetail.tsx`, `apps/web/app/components/marketplace/CheckoutPanel.tsx:340-380`
- Test: `OrderEscrowDetail.test.tsx` (tạo nếu chưa có), `CheckoutPanel.test.tsx`

**Interfaces:**
- Consumes: Task 8, Task 9.
- Copy cố định (spec §3): "Xác nhận hoàn tất"/"Confirm completion"; "Báo vấn đề"/"Report a problem"; dòng phụ "Xác nhận hoàn tất sẽ chuyển tiền cho người bán. Nếu sau đó mới phát hiện lỗi, bạn vẫn báo được trong {claim_days} ngày."; khối "Quyền lợi sau mua"; nút "Báo lỗi sau mua"; hết hạn: "Đã hết thời hạn báo lỗi. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản."; upload dở: "Khiếu nại đã gửi; một số bằng chứng chưa tải lên được, hãy nộp lại ở mục Bằng chứng của vụ."

- [ ] **Step 1:** Test:
  - CLAIM_WINDOW: hai nút đúng nhãn + dòng phụ có số ngày từ server; "Báo vấn đề" mở form; gửi gọi `dispute` rồi `uploadAfterOpen`, xong gọi `onOpenCase(caseNo)`.
  - COMPLETED + available: khối quyền lợi có số ngày còn lại và max; gửi gọi `claim`.
  - COMPLETED + không available, chưa claim: câu hết hạn + link trang tài sản; có claim: trạng thái claim + link vụ việc, không nút.
  - `failed > 0` hoặc không thấy case: câu upload dở.
  - Lỗi 409 (`ALREADY_CLAIMED`, `CLAIM_WINDOW_OVER`) hiện câu từ mapping Task 8.
  - CheckoutPanel: không còn nút/form khiếu nại; có "Xác nhận hoàn tất" + link "Xem đơn hàng".
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(web): order detail handles problems before and after completion`.

### Task 11: Console staff nhập số tiền cho case `post_release`

**Files:**
- Modify: `apps/web/app/components/admin/DisputeConsoleView.tsx`, `apps/web/lib/disputes.ts` (typed data kèm `amount`)
- Test: `apps/web/app/components/admin/DisputeConsoleView.test.tsx`

- [ ] **Step 1:** Test: case `post_release` hiện "Khiếu nại sau mua", ngày hoàn tất, ô số tiền (mặc định số người mua yêu cầu, 1…`max_amount`) khi chọn favor_buyer; decide gửi `amount`; favor_seller không gửi; approve hiện `proposed_amount`; typed data xin kèm `amount`. Case thường không có ô số tiền.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS; `npm run typecheck && npm run lint && npx vitest run` xanh.
- [ ] **Step 5:** Commit `feat(web): staff set the refund amount on post-release cases`.

**🛑 Checkpoint P3** (kèm UAT tay trên local: mua → `sandbox_pay.py` → xác nhận hoàn tất → báo lỗi sau mua kèm ảnh).

---

## P4 — E2E, tài liệu, CI local

### Task 12: E2E

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_dispute.py` (section "post-release claim", dùng `paid_order()` có sẵn); `compose.e2e.yml` nếu cần env.

- [ ] **Step 1:** Viết section: confirm đơn → `POST /claims` (requested = holdback) → upload PNG làm evidence sau khi case có → tua `/dev/clock` qua `RESPONSE_WINDOW` → case IN_REVIEW, không analysis → moderator decide 403 → admin A decide favor_buyer 50% → admin B approve → tua qua appeal window → refund `post_release_claim` = 50% holdback, đơn COMPLETED, buyer vẫn tải được → claim lần 2 → 409 `ALREADY_CLAIMED` → `/dispute` trên đơn COMPLETED khác → 409 `USE_POST_RELEASE_CLAIM` → tua 15 ngày → claim → 409 `CLAIM_WINDOW_OVER`.
- [ ] **Step 2:** Rebuild image escrow, dispute, notification trên p3e2e; `python e2e_dispute.py` → toàn bộ xanh (cũ + mới); gặp RATE_LIMITED thì xoá `auth:rl:*` trong Redis p3e2e.
- [ ] **Step 3:** Commit `test(dispute-service): e2e for post-release claims`.

### Task 13: ADR-053, HANDOVER, CLAUDE.md, CI local

**Files:**
- Create: `docs/decisions/053-order-problem-reports-post-release-claims.md` (Proposed; thực hiện ADR-038 D8: 14 ngày, holdback 10%, FIAT_QR, không rule tự động, four-eyes luôn; bằng chứng trong form; đổi nhãn nút)
- Modify: `services/escrow-service/HANDOVER.md`, `services/dispute-service/HANDOVER.md` (nguyên tắc + bản đồ file + việc mở), `docs/escrow/01_DESIGN.md` §8 (đánh dấu P7 đã làm; ghi lệch: dùng `kind` có sẵn), `CLAUDE.md` + `AGENTS.md` (thêm `053-...` vào hàng Module 05/06)

- [ ] **Step 1:** Viết tài liệu.
- [ ] **Step 2:** `graphify update .`; commit `docs(escrow-service): ADR-053 post-release claims` và `chore(graphify): update graph`.
- [ ] **Step 3:** CI local (script `local-ci.sh` trong scratchpad: go-unit + go-int cho escrow, dispute, notification; web lint/typecheck/build) → xanh.

**🛑 Checkpoint P4:** báo kết quả; hỏi owner có push + mở PR vào `main` không.
