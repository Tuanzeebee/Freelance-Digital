# Job Dispute Giai đoạn 1 + D21 Legal Hold — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner chose native execution, no subagents). **Stop after each phase for owner approval** before starting the next. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Keep delivered files of contracts under hold out of retention, let both parties record milestone payment, compute per-milestone rights, and build the gated `contract-v2` (acceptance criteria + 7-day payment deadline).

**Architecture:** All in job-service (`handler → usecase → repository → entity`), following ADR-041's patterns: append-only tables with `job.forbid_mutation`, writes inside `ContractUsecase.locked` (job → contract), computed states in `milestoneStates`, new hash-chain kinds via `unchainedSQL`, outbox events bound in notification-service first. Web adds panels to the existing "Bàn giao & nghiệm thu" tab.

**Tech Stack:** Go 1.26 + Fiber v2, PostgreSQL 16 + golang-migrate, RabbitMQ outbox, Next.js 14 + Vitest.

**Spec:** [ADR-062](../../decisions/062-job-dispute-payment-record-legal-hold.md) (G1–G14). Background: [ADR-041](../../decisions/041-job-delivery-acceptance.md), `services/job-service/HANDOVER.md` principles 74–77.

## Global Constraints

- No new dependency (Go, npm, Python).
- Prova never receives, holds or pays money; nothing here moves money or touches escrow-service.
- Errors wrapped `fmt.Errorf("Usecase.Method: %w", err)`; never bare `return err`.
- Test names `TestUsecaseName_Scenario_ExpectedResult`; usecase coverage stays ≥ 80% (today 87.5%).
- Go tests run via `scripts/go-test.sh job-service ./... -p 1 -cover` (AppControl blocks host test binaries); notification-service queue tests with `WITH_RABBIT=1`.
- Every `.down.sql` refuses once data that cannot come back exists (ADR-041 convention).
- Response envelope unchanged; new error codes go through `fail()` in `internal/handler/handler.go`.
- Event payloads carry ids, milestone seq and flags only: never reference, note, reason or amount.
- `contract-v1.txt` text never changes. New contracts keep `contract-v1` until the lawyer approves v2 (G11).
- Times: VN calendar via existing `vnToday`; stored UTC.

## Review Focus

1. **Hold placed while a purge round runs** → files of the held contract that the round has not locked yet survive. Test in Task 1.2.
2. **Same moderator places and releases a hold** → 403. Test in Task 1.2.
3. **Freelancer confirms a declaration twice, or confirms and contests concurrently** → exactly one response row, the other call 409. Test in Task 2.2.
4. **Payment recorded on a milestone of a `terminated` contract that was accepted before termination** → allowed, rights computed. Test in Task 2.2.
5. **v2 revision request with `criteria_refs` out of range or empty** → 400 `criteria_refs`, nothing written. Test in Task 3.2.

---

## Phase 1 — D21 Legal Hold (G1–G5)

### Task 1.1: Schema and repository for holds

**Files:**
- Create: `services/job-service/migrations/0025_retention_holds.{up,down}.sql`
- Create: `services/job-service/internal/repository/holds.go`
- Modify: `services/job-service/internal/entity/contract.go` (add `RetentionHold`)
- Modify: `services/job-service/internal/repository/retention.go:21-22` (`deliveredDueSQL`)
- Test: `services/job-service/internal/usecase/hold_migration_integration_test.go`

**Interfaces:**
- Produces: `entity.RetentionHold{ID, ContractID uuid.UUID; Source, ReasonCode, ReasonText, SourceRef string; PlacedBy *uuid.UUID; PlacedAt time.Time; ReleasedAt *time.Time; ReleasedBy *uuid.UUID; ReleaseReason string}`
- Produces: `(*Tx).InsertHold(ctx, h *entity.RetentionHold) error`, `(*Tx).ReleaseHold(ctx, id, by uuid.UUID, reason string, at time.Time) error`, `(*Tx).HoldByID(ctx, id) (*entity.RetentionHold, error)` (FOR UPDATE), `(*Tx).LockDeliveredFiles(ctx, contractID) error`, `(*Store).HoldsForContract(ctx, contractID) ([]entity.RetentionHold, error)`

Table `job.retention_holds`: `id UUID PK`, `contract_id UUID NOT NULL REFERENCES job.contracts`, `source TEXT CHECK IN ('moderator','dispute_case')`, `reason_code TEXT CHECK IN ('dispute','legal_request','abuse_report','other')`, `reason_text TEXT CHECK char_length 1–500`, `source_ref TEXT` (case no, NULL for moderator), `placed_by UUID` (NULL ⇔ `source='dispute_case'`), `placed_at`, `released_at/released_by/release_reason` (all NULL or all set; reason 1–500). Index `(contract_id) WHERE released_at IS NULL`. Trigger: DELETE refused; UPDATE allowed only when OLD.released_at IS NULL and only the three `released_*` columns change.

`deliveredDueSQL` gains `AND NOT EXISTS (SELECT 1 FROM job.retention_holds h WHERE h.contract_id = a.contract_id AND h.released_at IS NULL)`. `unsubmittedDueSQL` unchanged (G1).

- [ ] **Step 1: Write failing migration tests**
  - `TestHoldMigration_UpdateAfterRelease_Refused`: release once OK; second UPDATE raises; DELETE raises.
  - `TestHoldMigration_DownRefusedWithHolds`: down with one row errors.
- [ ] **Step 2: Run, expect FAIL** — `scripts/go-test.sh job-service ./internal/usecase -run TestHoldMigration -p 1` → table does not exist.
- [ ] **Step 3: Write migration, entity, repository functions above.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(job-service): retention holds schema (ADR-062 G1)`

### Task 1.2: Hold usecase, retention respects holds, routes

**Files:**
- Create: `services/job-service/internal/usecase/hold.go`
- Modify: `services/job-service/internal/usecase/errors.go` (`ErrSameModerator`)
- Modify: `services/job-service/internal/handler/handler.go` (routes, `fail()` mapping `ErrSameModerator → 403 SAME_MODERATOR`)
- Create: `services/job-service/internal/handler/holds.go`
- Modify: `services/job-service/internal/config/config.go:163-166` (drop the D21 refusal; default stays `true`)
- Test: `services/job-service/internal/usecase/hold_integration_test.go`, `internal/handler/holds_test.go`, `internal/config/config_test.go`

**Interfaces:**
- Consumes: Task 1.1 repository.
- Produces: `(*ContractUsecase).PlaceHold(ctx, v Viewer, contractID uuid.UUID, in HoldInput) (*entity.RetentionHold, error)`, `(*ContractUsecase).ReleaseHold(ctx, v Viewer, holdID uuid.UUID, reason string) (*entity.RetentionHold, error)`, `(*ContractUsecase).Holds(ctx, v Viewer, contractID uuid.UUID) ([]entity.RetentionHold, error)`; `HoldInput{ReasonCode, ReasonText string}`; `(*ContractUsecase).PlaceSystemHold(ctx, contractID uuid.UUID, caseNo string) error` and `ReleaseSystemHold(ctx, contractID uuid.UUID, caseNo, reason string) error` (no route; Giai đoạn 2 consumer calls them).
- Routes: `POST /moderation/jobs/contracts/:id/holds`, `POST /moderation/jobs/holds/:hid/release`, `GET /moderation/jobs/contracts/:id/holds` — `requireIdentity` + `write`/`read` limiter like line 126.

`PlaceHold` runs in `locked`: lock contract, then `LockDeliveredFiles` (`SELECT id FROM job.attachments WHERE contract_id=$1 AND delivery_id IS NOT NULL FOR UPDATE`), then insert (G4). Non-moderator → 404 (do not reveal; matches stranger handling). The release route only releases `source='moderator'` holds; releasing a `dispute_case` hold through it → 409 `INVALID_STATE`. `ContractView` does not expose holds to parties (G3).

- [ ] **Step 1: Write failing tests**
  - `TestHold_ModeratorPlaces_RetentionSkipsDeliveredFiles`: closed contract past 12 months, one hold → `Retention(dryRun=false)` purges 0 delivered files of it, still purges another unheld contract's file.
  - `TestHold_Released_NextRoundPurges`: after release by second moderator, next round purges.
  - `TestHold_SameModeratorReleases_Forbidden`: `errors.Is(err, ErrSameModerator)`.
  - `TestHold_PlacedDuringPurgeRound_UnlockedFilesKept`: start a tx holding `FOR UPDATE` on file A of contract C (simulated round), place hold concurrently on C, commit round deleting A only; file B of C still has object.
  - `TestHold_PartyOrStranger_NotFound`: client, freelancer and stranger get `ErrNotFound`; `GET /contracts/:id` for parties has no hold field.
  - `TestHold_ReleaseDisputeCaseHoldByRoute_InvalidState`.
  - `TestHold_ValidateInput`: reason_code outside set → 400 `reason_code`; reason_text "" or 501 chars → 400 `reason_text`.
  - config: `TestLoad_ProductionRetentionDryRunFalse_Allowed` (replaces the refusal test).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement usecase, handler, config change.**
- [ ] **Step 4: Run** `scripts/go-test.sh job-service ./... -p 1 -cover` and `-race` on `./internal/usecase` → PASS, usecase ≥ 80%.
- [ ] **Step 5: E2E** add `27a–27c` to `services/asset-service/test/e2e/e2e_job.py`: moderator holds closed contract, purge round keeps file (download 200), second moderator releases, round purges (410). Run on `p3e2e` stack.
- [ ] **Step 6: Docs** HANDOVER job-service: new principle (holds), map rows, ADR-041 D21 line → "đóng bởi ADR-062 G1". ADR-062 Kiểm chứng: Phase 1 results.
- [ ] **Step 7: Commit** `feat(job-service): legal hold blocks delivery purge (ADR-062 G1-G5)`; `graphify update .`

**⏸ Checkpoint 1 — stop for owner approval** (also ask whether to switch staging to `RETENTION_DRY_RUN=false`).

---

## Phase 2 — Payment record and rights status (G6–G10, G14)

### Task 2.1: Schema, chain kind, notification bindings

**Files:**
- Create: `services/job-service/migrations/0026_milestone_payments.{up,down}.sql`
- Create: `services/job-service/internal/repository/payments.go`
- Modify: `services/job-service/internal/repository/chain.go` (`unchainedSQL`: source `milestone_payment`)
- Modify: `services/job-service/internal/entity/contract.go` (`MilestonePayment`)
- Modify: `services/notification-service/internal/queue/*` binding list + `internal/usecase` builders for the three keys
- Test: `services/job-service/internal/usecase/payment_migration_integration_test.go`, notification-service `TestBuild_PaymentEvents_*`, `TestRun_*Routed_*`

**Interfaces:**
- Produces: `entity.MilestonePayment{ID, ContractID uuid.UUID; MilestoneSeq int; Kind string /* declared|confirmed|contested */; AccountID uuid.UUID; DeclarationID *uuid.UUID; Method, Reference, Note, Reason string; PaidOn string /* YYYY-MM-DD */; AmountVND int64; At time.Time}`
- Produces: `(*Tx).InsertPayment(ctx, p *entity.MilestonePayment) error` (23505 on `declaration_id` surfaces as `repository.ErrDuplicate`), `(*Tx).PaymentsFor(ctx, contractID) ([]entity.MilestonePayment, error)`; `(*Store).PaymentsFor` same for views.

Table `job.milestone_payments`, trigger `job.forbid_mutation`. CHECKs: `kind='declared'` ⇒ `declaration_id IS NULL`, method in set, reference 1–64, `paid_on` set, `amount_vnd > 0`; `kind='contested'` ⇒ `declaration_id IS NOT NULL` and reason 1–500; `kind='confirmed'` ⇒ method/reference/reason NULL. `UNIQUE(declaration_id)`. Trigger: at most 3 `declared` per `(contract_id, milestone_seq)`. FK `declaration_id → milestone_payments(id)`. Index `(contract_id, milestone_seq)`. Chain kind `milestone_payment` added to `chain_events_kind_check`; payload has all columns. Down refuses when rows exist.

- [ ] **Step 1: Failing tests**
  - `TestPaymentMigration_FourthDeclaration_Refused`.
  - `TestPaymentMigration_TwoResponsesOneDeclaration_Unique`.
  - `TestPaymentMigration_UpdateOrDelete_Refused`.
  - `TestChain_MilestonePayment_Anchored`: a declared row appears once in `chain_events` with kind `milestone_payment`; older rows' hashes unchanged.
  - notification-service: `TestBuild_PaymentDeclared_FreelancerOnly`, `TestBuild_PaymentConfirmedContested_ClientOnly`, payload has no reference/reason.
- [ ] **Step 2: Run, FAIL.**  - [ ] **Step 3: Implement.**  - [ ] **Step 4: Run both services, PASS.**
- [ ] **Step 5: Commit** two commits: `feat(notification-service): bind payment events (ADR-062 G10)` then `feat(job-service): milestone payments schema (ADR-062 G6)`.

### Task 2.2: Payment usecase, rights status, routes

**Files:**
- Create: `services/job-service/internal/usecase/payment.go`
- Modify: `services/job-service/internal/usecase/delivery.go` (`MilestoneDelivery` gains payment + rights fields; `milestoneStates` takes payments)
- Modify: `services/job-service/internal/usecase/events.go` (`TopicPaymentDeclared`, `TopicPaymentConfirmed`, `TopicPaymentContested`, `schemaVersionFor` → 2)
- Modify: `services/job-service/internal/usecase/errors.go` (`ErrPaymentClosed`, `ErrDeclarationAnswered`)
- Create: `services/job-service/internal/handler/payments.go`; Modify `handler.go`
- Test: `internal/usecase/payment_integration_test.go`, `internal/usecase/payment_test.go`, `internal/handler/payments_test.go`

**Interfaces:**
- Consumes: Task 2.1.
- Produces: `(*ContractUsecase).DeclarePayment(ctx, v Viewer, id uuid.UUID, seq int, in PaymentInput) (*ContractView, error)`; `ConfirmPayment(ctx, v, id, seq int, declarationID *uuid.UUID) (*ContractView, error)` (nil = freelancer records receipt with no declaration); `ContestPayment(ctx, v, id, seq int, declarationID uuid.UUID, reason string) (*ContractView, error)`; `PaymentInput{Method, Reference, PaidOn, Note string}`.
- Produces on `MilestoneDelivery`: `Payment string /* unpaid|declared|confirmed|contested */`, `PaymentConfirmedAt *time.Time`, `Payments []entity.MilestonePayment` (parties + moderators only), `Rights string /* with_freelancer|transferred|licensed */`. Pure helper `rightsStatus(rightsKind, deliveryState, payment string) string`.
- Routes: `POST /contracts/:id/milestones/:seq/payments` (client), `POST /contracts/:id/milestones/:seq/payments/confirm` body `{declaration_id?}` (freelancer), `POST /contracts/:id/milestones/:seq/payments/:pid/contest` body `{reason}` (freelancer).
- Error codes: `PAYMENT_CLOSED` 409 (milestone already confirmed, or contract `draft`/`sent`/`cancelled`), `DECLARATION_ANSWERED` 409, `DECLARATION_OPEN` 409 (declare while latest declaration unanswered), `DECLARATIONS_EXHAUSTED` 409 (4th declare), wrong role 403 `FORBIDDEN`, stranger 404.

Rules (G7): `PaidOn` ≤ today VN and ≥ contract `signed_at` day; `AmountVND` snapshotted from the milestone; allowed contract states `signed|completed|terminated`. All writes in `locked`; each inserts the row and outbox event in the same tx.

- [ ] **Step 1: Failing tests**
  - `TestRightsStatus_Table`: (assignment, accepted, confirmed) → `transferred`; (exclusive_license, auto_accepted, confirmed) → `licensed`; (assignment, accepted, declared) → `with_freelancer`; (assignment, in_review, confirmed) → `with_freelancer`.
  - `TestValidatePayment`: method outside set, reference "" / 65 chars, paid_on in the future or before signing, note 501 chars → 400 with that field.
  - `TestPayment_DeclareConfirm_RightsTransferred_EventsOnce`: one `job.payment_declared` to freelancer, one `job.payment_confirmed` to client.
  - `TestPayment_ContestThenRedeclare_ThirdContestFourthDeclareExhausted`.
  - `TestPayment_ConfirmAndContestConcurrent_OneResponse` (Review Focus 3): 2 goroutines, exactly one success, other `ErrDeclarationAnswered`.
  - `TestPayment_FreelancerRecordsReceiptWithoutDeclaration_Confirmed`.
  - `TestPayment_TerminatedContractAcceptedMilestone_Allowed` (Review Focus 4).
  - `TestPayment_AfterConfirmed_PaymentClosed`; `TestPayment_DraftContract_PaymentClosed`.
  - `TestPayment_WrongRole_Forbidden_Stranger404`.
  - handler: `TestPaymentRoutes_ErrorCodes` covers the five codes.
- [ ] **Step 2: Run, FAIL.**  - [ ] **Step 3: Implement.**  - [ ] **Step 4: Run all, `-race`, PASS, coverage ≥ 80%.**
- [ ] **Step 5: E2E** `27d–27h`: declare → freelancer sees `declared`; contest → client re-declares; confirm → `rights: transferred`; stranger 404; `verify_contract_proof.py` VERIFIED with `milestone_payment` leaves.
- [ ] **Step 6: Docs** HANDOVER principles + map; ADR-062 Kiểm chứng.
- [ ] **Step 7: Commit** `feat(job-service): two-sided milestone payment record and rights status (ADR-062 G6-G10)`; `graphify update .`

### Task 2.3: Web payment panel

**Files:**
- Modify: `apps/web/lib/contracts.ts` (types `MilestonePayment`, `payment`, `rights`; API calls `declarePayment`, `confirmPayment`, `contestPayment`; label maps)
- Modify: the deliveries tab component used by `?ctab=deliveries` (find via `grep -rn "ctab=deliveries" apps/web`), add `PaymentPanel` in a new file next to it
- Modify: notification text map for the three event types (same file that holds `job.delivery_accepted` copy)
- Test: `PaymentPanel.test.tsx`, `contracts.test.ts`

Read `apps/web/AGENTS.md` + `apps/web/DESIGN.md` first; invoke `frontend-design` + `impeccable` (owner rule). Copy is plain Vietnamese and must say Prova only records, never moves money: "Prova chỉ ghi nhận việc thanh toán giữa hai bên, không nhận hay giữ tiền."

- Client, milestone not confirmed, no open declaration: form "Tôi đã thanh toán" (method select, reference, `<input type="date">` paid_on, note).
- Freelancer with open declaration: "Đã nhận" / "Chưa nhận được" (reason required). Without declaration: "Ghi nhận đã nhận tiền".
- Every milestone shows chips: payment status, rights ("Quyền thuộc Bên B" / "Đã chuyển quyền cho Bên A" / "Bên A có giấy phép sử dụng").
- History list of payment rows, newest first.

- [ ] **Step 1: Failing Vitest**: client sees form only when allowed; freelancer sees contest reason required (submit disabled when empty); rights chip text per state; server error code `DECLARATION_OPEN` renders its message.
- [ ] **Step 2: FAIL.**  - [ ] **Step 3: Implement.**  - [ ] **Step 4:** `pnpm --filter web tsc && lint && vitest run && next build` green.
- [ ] **Step 5: UAT list** add U-items (declare, contest, re-declare, confirm, rights chip, notifications both sides) to HANDOVER §9.
- [ ] **Step 6: Commit** `feat(web): milestone payment record panel (ADR-062 G6, G9)`.

**⏸ Checkpoint 2 — stop for owner approval + UAT.**

---

## Phase 3 — `contract-v2` built but off (G11–G13)

### Task 3.1: Template, caps, criteria schema

**Files:**
- Create: `services/job-service/internal/usecase/templates/contract-v2.txt` (v1 text + criteria lines under each milestone, §5 payment within 7 calendar days of acceptance recorded on Prova, §6 rights pass on acceptance **and payment confirmed on Prova**, §10 names the Prova job dispute process; header line "BẢN NHÁP — CHỜ LUẬT SƯ DUYỆT" kept until approval)
- Modify: `services/job-service/internal/usecase/contract.go` (`contractTemplateV2`, embed, `newContractTemplate = contractTemplateV1`, render picks by `c.Template`)
- Modify: `services/job-service/internal/usecase/delivery.go:51-65` (`templateCap` gains `Criteria bool`, `PaymentDueDays int`; v2 = `{AutoAccept:false, Criteria:true, PaymentDueDays:7}`)
- Create: `services/job-service/migrations/0028_contract_v2.{up,down}.sql` (0027 is taken by `receipt_evidence`, ADR-062 G6 rev.): `contract_milestones.acceptance_criteria JSONB` (array 1–10 of strings 1–300, CHECK via `jsonb_typeof` + function), D10 lock trigger also covers it; `delivery_reviews.criteria_refs INT[]` (NULL or non-empty); reminder kinds `payment_due_soon`, `payment_overdue`; chain payload of `delivery_review` adds `criteria_refs` only when NOT NULL (old hashes unchanged)
- Modify: `internal/usecase/contract_usecase.go` `Create` uses `newContractTemplate`; `validateContract` requires criteria iff `templateCaps[t].Criteria`
- Test: `contract_v2_integration_test.go`, `contract_test.go`

**Interfaces:**
- Produces: `Milestone.AcceptanceCriteria []string` (`json:"acceptance_criteria,omitempty"`); `ContractInput` milestones carry it; `paymentDueAt(acceptedAt time.Time, days int) time.Time` = `vnToday(acceptedAt).AddDate(0,0,days+1).UTC()`.
- Test helper (test files only): `useTemplate(t, e, contractID, contractTemplateV2)` sets `contracts.template` by SQL; no env var, no route.

- [ ] **Step 1: Failing tests**
  - `TestCreate_DefaultTemplate_StillV1` (guards G11).
  - `TestPaymentDueAt_Table`: accepted 2026-11-24 10:00 VN → due 2026-12-02 00:00 VN (= 2026-12-01T17:00Z); accepted 23:59 VN same → same due; 00:00 VN 2026-11-25 → 2026-12-03 00:00 VN.
  - `TestValidateContract_V2_CriteriaRequired`: 0 or 11 criteria, a 301-char line → 400 `milestones[i].acceptance_criteria`; v1 with criteria → 400 too.
  - `TestContractV2_Render_HasCriteriaAndPaymentClause`.
  - `TestContractV2Migration_CriteriaLockedAfterSend`.
  - `TestChain_DeliveryReviewWithoutRefs_HashUnchanged`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(job-service): contract-v2 template with acceptance criteria, gated off (ADR-062 G11)`.

### Task 3.2: Criteria-based revisions, payment deadline, reminders

**Files:**
- Modify: `internal/usecase/delivery.go` (`RequestRevision` signature adds `criteriaRefs []int`; `milestoneStates` adds `PaymentDueAt *time.Time`, `PaymentOverdue bool` for v2 only)
- Modify: `internal/handler/deliveries.go` (body `criteria_refs`)
- Modify: `internal/usecase/reminder.go` (round for `payment_due_soon` 24h before, `payment_overdue` at due and 7 days later, both parties; skip when confirmed or template has `PaymentDueDays == 0`)
- Modify: notification-service text/builders for the two reminder kinds (reuse the reminder event path that carries `review_overdue`)
- Test: `delivery_round_integration_test.go`, `reminder_integration_test.go`, `reminder_test.go`

**Interfaces:**
- Changes: `(*ContractUsecase).RequestRevision(ctx, v Viewer, id, deliveryID uuid.UUID, reason string, criteriaRefs []int) (*ContractView, error)`. v1: refs must be empty (400 `criteria_refs`). v2: 1..n, unique, non-empty.

- [ ] **Step 1: Failing tests**
  - `TestRequestRevision_V2_RefsOutOfRangeOrEmpty_400_NothingWritten` (Review Focus 5).
  - `TestRequestRevision_V1_RefsGiven_400`.
  - `TestRequestRevision_V2_ValidRefs_StoredAndChained`.
  - `TestMilestoneStates_V2_PaymentDueAndOverdue`; v1 has nil `PaymentDueAt`.
  - `TestPaymentReminder_DueSoonOnce_OverdueTwice_StopsWhenConfirmed` (concurrent rounds send once each, like `TestAutoAccept_*_Concurrent`).
  - `TestPaymentReminder_V1_Never`.
- [ ] **Step 2–4:** FAIL → implement → PASS; full suite + `-race`; both services.
- [ ] **Step 5: E2E** `27i–27k` on a contract switched to v2 by SQL in the E2E script (dev DB only): revision with refs, accept, `payment_due_at` shown, reminder after dev-clock jump if available, else assert via DB.
- [ ] **Step 6: Docs** HANDOVER (template caps now three fields; how to switch v2 on: one-line `newContractTemplate` + web criteria editor, both after lawyer sign-off); ADR-062 Kiểm chứng.
- [ ] **Step 7: Commit** `feat(job-service): criteria-based revisions and payment deadline for contract-v2 (ADR-062 G11-G13)`; `graphify update .`

Skipped on purpose: web editor for criteria and the v2 revision picker. They only matter once v2 is switched on, and building them now ships UI nobody can reach. Add them in the activation change.

**⏸ Checkpoint 3 — stop for owner approval.** Then: send `contract-v2.txt` to the lawyer; Giai đoạn 2 ADR/plan starts from G2-1…G2-4.

---

## Deploy order (each phase)

notification-service (bindings) → job-service migrations → job-service → web. Same as ADR-041; reversed order sends events to DLQ.
