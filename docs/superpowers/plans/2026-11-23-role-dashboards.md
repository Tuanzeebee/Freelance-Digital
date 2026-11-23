# Role Dashboards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hardcoded client Spending dashboard and Financial Report with real numbers, and add a freelancer Earnings dashboard.

**Architecture:** escrow-service, job-service and billing-service each get one read-only stats endpoint over their own tables, read in one REPEATABLE READ transaction. The web calls the three through the Gateway with one react-query `useQuery` each and renders every block from its own response.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx (services), Next.js 14 + react-query + Tailwind (web), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-role-dashboards-design.md` (rev. 2). Every field below is defined in its "Financial definitions" section; the plan does not redefine them.

**Execution (owner, standing):** native, no subagents; stop after each Phase for owner approval.

## Global Constraints

- No new dependency (Go or npm). Charts reuse `apps/web/app/components/admin/AdminChart.tsx`; CSV is a Blob with a UTF-8 BOM.
- Job milestone money is never added to "spent" or "earned"; its block carries VN "Giá trị hợp đồng, chưa thanh toán qua Prova" / EN "Contract value, not paid through Prova".
- Totals count VND only. `AVAX_WEI` shows on its own "demo" line only for SANDBOX viewers, stays a string, formatted with `formatAVAX(string)`, never `Number()`.
- Cash basis (spec D8); "refunded" = reasons `dispute_buyer`, `clawback` only (D10); plan money = `rail='vietqr'` only (D9).
- Months: `to_char(ts AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`. Ranges are instants, half-open `[from, to)`.
- Range query: `from`, `to` RFC3339; default `to`=now, `from`=`to`−12 months; `all=true` (only value allowed) drops `from` and is refused with `from`; `limit` 1–500, default 10; `from > to`, span > 1096 days, bad value → `400 VALIDATION_ERROR`; `from == to` → 200 zeros.
- Every response: `as_of` (transaction `now()`), arrays never `null`, `recent_total` beside every `recent`.
- One `pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}` transaction per request.
- Account only from the signed identity.
- Go: `handler → usecase → repository`; errors wrapped `fmt.Errorf("Type.Method: %w", err)`; parameterized SQL only; tests `TestUsecaseName_Scenario_ExpectedResult`; usecase coverage ≥ 80%.
- Go tests: `bash scripts/go-test.sh <service> [go test args]` (throwaway Postgres). Never point `TEST_DATABASE_URL` at the dev DB. `go build`/`go vet` locally need `export GOPATH="$USERPROFILE/go"`.
- Month-boundary fixtures (all services): `2026-10-31T17:30:00Z` → `"2026-11"`; `2026-10-31T16:59:59Z` → `"2026-10"`; with `to=2026-11-01T00:00:00+07:00` the first is excluded, the second included.
- Web tests: `cd apps/web && npx vitest run <path>`.
- Commits: Conventional Commits with service scope, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- UI tasks invoke frontend-design and impeccable first and follow `apps/web/DESIGN.md`.

## Review Focus

1. Money counted twice across escrow states (held before vs after completion, payouts vs holdbacks, refunds vs completed). Pinned by the two reconciliation tests in Task 1.
2. Partial and repeated clawbacks on a completed order shift buyer `refunded`, seller `clawed_back` and `held` by exactly the clawed amounts. Task 1.
3. A timestamp at 00:30 VN on the 1st lands in the new month, and a preset range ends where VN midnight ends. Tasks 1, 3, 4 (fixtures in Global Constraints) and Task 5 (presets).
4. Switching account while the previous account's requests are still in flight never shows the old numbers. Task 5.
5. An exported CSV that is cut at 500 rows says so in the page and the file name, and no text cell can run as a formula. Task 8.

---

## Phase 1 — escrow-service

### Task 1: escrow stats usecase + repository

**Files:**
- Create: `services/escrow-service/internal/usecase/stats_range.go`, `stats_range_test.go`
- Create: `services/escrow-service/internal/repository/stats.go`
- Modify: `services/escrow-service/internal/usecase/read_usecase.go` (add `Stats` next to `Summary`)
- Test: `services/escrow-service/internal/usecase/stats_integration_test.go` (uses `newEnv`, `e.completed()`, `e.create`, `e.webhook`, the payout and clawback usecases from `integration_test.go`)

**Interfaces:**
- Produces:
  - `type StatsRange struct { From *time.Time; To time.Time; Limit int }`
  - `func ParseStatsRange(from, to, all, limit string, now time.Time) (StatsRange, error)`; errors wrap the service's `ErrValidation` (`usecase/errors.go`).
  - `func (s *Store) EscrowStats(ctx context.Context, accountID uuid.UUID, r repository.StatsRange) (*repository.EscrowStats, error)` (repository has its own `StatsRange` with the same fields, so layers stay one-way)
  - `func (u *OrderUsecase) Stats(ctx context.Context, viewer Viewer, r StatsRange) (*repository.EscrowStats, error)`
  - JSON = spec §`GET /me/escrow-stats` exactly.

- [ ] **Step 1: Failing unit tests for `ParseStatsRange`** — `_Empty_Defaults12Months` (From = now−12 months, To = now, Limit 10) · `_AllTrue_NoFrom` · `_AllWithFrom_Validation` · `_AllNotTrue_Validation` · `_FromAfterTo_Validation` · `_FromEqualsTo_OK` · `_Over1096Days_Validation` · `_BadTime_Validation` · `_LimitZeroOr501_Validation`.
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service -run TestParseStatsRange ./internal/usecase/`.
- [ ] **Step 3: Implement** `stats_range.go` (`time.Parse(time.RFC3339, …)`, `strconv.Atoi`) with `// ponytail: copied in job-service and billing-service; move to packages/ if a fourth service needs it`.
- [ ] **Step 4: Failing integration tests** (values in VND unless stated):
  - `TestEscrowStats_BuyerFlows_SpentRefundedNetCompleted`: orders funded 100 000 (completed), 200 000 (completed), 300 000 (dispute → favor buyer → refund executed). Assert `spent=600000`, `completed=300000`, `refunded=300000`, `net_spent=300000`.
  - `TestEscrowStats_BuyerSnapshots_InEscrowAndRefundPending`: one `CLAIM_WINDOW`, one `DISPUTED`, one `REFUND_PENDING` (refund still `REQUESTED`). Assert `in_escrow` = first two, `refund_pending` = third, and `refunded=0`.
  - `TestEscrowStats_NonOrderRefunds_Ignored`: an `amount_mismatch` refund and a `duplicate_payment` refund (both executed) change neither `spent` nor `refunded`.
  - `TestEscrowStats_FailedRefund_Ignored`.
  - `TestEscrowStats_PartialClawbacks_FromHoldbackThenReserve`: completed order with holdback 13 800; clawback 5 000 then clawback 20 000. Assert buyer `refunded=25000` once both are executed, seller `clawed_back=13800`, holdback no longer in `held`, order still counted in `sales` (A4).
  - `TestEscrowStats_Held_NoDoubleCount`: seller has one `CLAIM_WINDOW` order (seller_net X) and one completed order with holdback `HELD` (H) and main payout `SCHEDULED` (M). Assert `held = X + H`, `scheduled = M`.
  - `TestEscrowStats_ReconcileBuyer_AllTime`: mixed fixture without clawbacks, `all=true`: `spent == in_escrow + completed + refund_pending + refunded`.
  - `TestEscrowStats_ReconcileSeller_AllTime`: mixed fixture with a paid main payout, a released holdback payout, a held holdback and a clawback: `sales == paid_out + scheduled + held_holdbacks + clawed_back` (compute `held_holdbacks` in the test from the fixture).
  - `TestEscrowStats_MonthBoundaryVN_LocalMonthAndRangeEnd`: the two Global Constraints fixtures, set by UPDATE of `funded_at`/`completed_at`.
  - `TestEscrowStats_BuyerAndSellerSameAccount_SidesSeparate`; `TestEscrowStats_OtherAccount_SeesNothing`; `TestEscrowStats_AvaxOrder_OwnCurrencyKey`.
  - `TestEscrowStats_RecentLimit_TotalAndNewestFirst`: 3 funded orders, `Limit 1` → 1 row, newest, `recent_total=3`; unfunded orders never listed.
  - `TestEscrowStats_NoRows_ZerosAndEmptyArrays`.
- [ ] **Step 5: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service -run TestEscrowStats ./internal/usecase/`.
- [ ] **Step 6: Implement `Store.EscrowStats`** in `repository/stats.go`: one REPEATABLE READ read-only tx; `SELECT now()` for `as_of`; buyer and seller aggregates per currency with `FILTER` clauses on the timestamps the spec names; monthly as `UNION ALL` of buyer funded (`spent`), refunds executed (`refunded`), seller completed (`sales`), grouped by month+currency; recent ordered by `coalesce(completed_at, funded_at) DESC` with `count(*) OVER ()` for `recent_total`. Flow filter shape: `($2::timestamptz IS NULL OR ts >= $2) AND ts < $3`. `net_spent` is computed in Go with `math/big`. Then `OrderUsecase.Stats`.
- [ ] **Step 7: Run, expect PASS**; `bash scripts/go-test.sh escrow-service -cover ./internal/usecase/`.
- [ ] **Step 8: Performance check** — a throwaway test behind `-run TestEscrowStatsPerf` (skipped unless `STATS_PERF=1`) that inserts 50 000 orders over 1 000 accounts (one with 2 000), runs each query with `EXPLAIN (ANALYZE, BUFFERS)` for the heaviest account and logs plan and time. Pass: per-account index used, < 20 ms each. A slow query → stop and propose an index to the owner. Do not commit the perf test unless the owner asks.
- [ ] **Step 9: Commit** — `feat(escrow-service): add per-account escrow stats with range and months`

### Task 2: escrow handler + Gateway route

**Files:**
- Modify: `services/escrow-service/internal/handler/handler.go` (route next to `/me/escrow-summary` line 66; handler next to `escrowSummary`)
- Test: `services/escrow-service/internal/handler/handler_test.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go:219` (add `"/me/escrow-stats"` to the escrow prefix list)
- Test: the Gateway's existing routing test file; `mcp_guard_test.go` unchanged

**Interfaces:**
- Consumes: `ParseStatsRange`, `OrderUsecase.Stats` (Task 1).
- Produces: `GET /api/v1/me/escrow-stats?from&to&all&limit`.

- [ ] **Step 1: Failing handler tests** — `TestEscrowStatsHandler_NoIdentity_401`, `_FromAfterTo_400Validation`, `_AllWithFrom_400Validation`, `_Valid_200Envelope` (checks `as_of`, `recent_total`); add the route to the route-table test if it lists routes.
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service ./internal/handler/`.
- [ ] **Step 3: Implement** `api.Get("/me/escrow-stats", requireIdentity, read, h.escrowStats)`; parse with `ParseStatsRange(c.Query("from"), c.Query("to"), c.Query("all"), c.Query("limit"), time.Now())`; errors through `fail(...)`.
- [ ] **Step 4: Failing Gateway test** — web token reaches escrow; no token → 401; MCP token refused. `bash scripts/go-test.sh api-gateway ./internal/proxy/` → FAIL.
- [ ] **Step 5: Add the path**; both suites PASS, `mcp_guard_test.go` included.
- [ ] **Step 6: Commit** — `feat(escrow-service): expose GET /me/escrow-stats`; `feat(api-gateway): route /me/escrow-stats to escrow-service`.

**→ Stop: owner reviews Phase 1.**

## Phase 2 — job-service and billing-service

### Task 3: job-service `/me/job-stats`

**Files:**
- Create: `services/job-service/internal/usecase/stats_range.go` + `stats_range_test.go` (copy of Task 1's, same tests)
- Create: `services/job-service/internal/repository/stats.go`, `services/job-service/internal/usecase/stats.go`, `services/job-service/internal/handler/stats.go`
- Modify: `services/job-service/internal/handler/handler.go` (route near `/me/proposals` line 107), the `cmd` wiring of usecases
- Modify: `services/api-gateway/internal/proxy/proxy.go:244` (add `"/me/job-stats"`)
- Test: `services/job-service/internal/usecase/stats_integration_test.go`, `services/job-service/internal/handler/stats_test.go`, Gateway routing test

**Interfaces:**
- Produces: `func (s *Store) JobStats(ctx, accountID uuid.UUID, r repository.StatsRange) (*repository.JobStats, error)`; `func (u *StatsUsecase) Mine(ctx, v Viewer, r StatsRange) (*repository.JobStats, error)`; JSON = spec §`GET /me/job-stats`.
- Accepted milestone in SQL: `EXISTS` a `delivery_reviews` row with decision `accepted|auto_accepted` on a delivery of `(contract_id, milestone_seq)` (spec V6); its date is that review's `at`.
- Accepted proposal in SQL: a contract with `proposal_id = p.id AND signed_at IS NOT NULL`.

- [ ] **Step 1: Failing integration tests** (seed through the usecases the existing integration tests use):
  - `TestJobStats_ClientAndFreelancerSameAccount_SidesSeparate`
  - `TestJobStats_AcceptedCounted_RevisionRequestedNot` (milestone 1 accepted, milestone 2 revision requested)
  - `TestJobStats_AutoAccepted_Counted` (insert the review row directly: no template enables auto-accept today)
  - `TestJobStats_AcceptedDatedByReview_NotBySigning` (signed in October, accepted in November → `contract_value` in October, `accepted_value` and `monthly` in November)
  - `TestJobStats_TerminatedContract_KeepsAcceptedMilestones` (accepted value kept, the rest not in `open_value`)
  - `TestJobStats_DeclinedOrCancelledContract_ProposalNotAccepted`
  - `TestJobStats_WithdrawnProposal_CountsAsSent`
  - `TestJobStats_JobCounts_InProgressByContract` (open job with signed contract → in progress; closed without → closed)
  - `TestJobStats_SoftDeletedJob_Excluded`
  - `TestJobStats_MonthBoundaryVN_LocalMonthAndRangeEnd` (review `at` fixtures)
  - `TestJobStats_OtherAccount_SeesNothing`; `TestJobStats_NoRows_Zeros`
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh job-service -run 'TestJobStats|TestParseStatsRange' ./internal/usecase/`.
- [ ] **Step 3: Implement** repository (one REPEATABLE READ read-only tx), usecase, handler (`asViewer` like `myContracts`), route `api.Get("/me/job-stats", requireIdentity, read, h.myJobStats)`, Gateway path.
- [ ] **Step 4: Handler + Gateway tests** — 401, 400 (`from > to`, `all` with `from`), 200 envelope; Gateway routes to job and refuses MCP.
- [ ] **Step 5: Run all three suites, PASS; coverage; performance check as Task 1 Step 8 (50 000 jobs/proposals).**
- [ ] **Step 6: Commit** — `feat(job-service): add GET /me/job-stats`; `feat(api-gateway): route /me/job-stats to job-service`.

### Task 4: billing-service `/billing/stats`

**Files:**
- Create: `services/billing-service/internal/usecase/stats_range.go` (+ tests), `services/billing-service/internal/repository/stats.go`
- Modify: `services/billing-service/internal/usecase/read_usecase.go` (add `Stats`), `services/billing-service/internal/handler/handler.go:47` (`me.Get("/stats", h.stats)`)
- Test: `services/billing-service/internal/usecase/read_usecase_integration_test.go`, `services/billing-service/internal/handler/handler_integration_test.go`

**Interfaces:**
- Produces: `GET /api/v1/billing/stats`, JSON = spec §`GET /billing/stats`. No Gateway change. Not in `mcpAllowlist`.

- [ ] **Step 1: Failing tests** — `TestBillingStats_VietqrPaidCounted_StripeListedNotCounted` (`recent` has both with `rail`, `paid_vnd` only vietqr) · `_OpenVoidExpired_Ignored` · `_CommittedCounted_ReleasedAndHeldNot` (three generations: committed, released, still holding) · `_CreditsDatedByCommit` · `_MonthBoundaryVN_LocalMonthAndRangeEnd` (`paid_at` fixtures) · `_OtherAccount_SeesNothing` · `_NoAccountRow_ZerosFree` · handler `TestBillingStatsHandler_FromAfterTo_400Validation`.
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh billing-service -run 'TestBillingStats|TestParseStatsRange' ./...`.
- [ ] **Step 3: Implement** repository (REPEATABLE READ read-only tx), usecase, handler.
- [ ] **Step 4: Run, PASS; `bash scripts/go-test.sh api-gateway ./internal/proxy/` (MCP guard still passes).**
- [ ] **Step 5: Commit** — `feat(billing-service): add GET /billing/stats`.

**→ Stop: owner reviews Phase 2.**

## Phase 3 — Web: client Spending overview

### Task 5: `lib/dashboardStats.ts`

**Files:**
- Create: `apps/web/lib/dashboardStats.ts`, `apps/web/lib/dashboardStats.test.ts`

**Interfaces:**
- Consumes: `api<T>(path)` (`lib/api.ts`), `useSession()` (`lib/session.ts`).
- Produces:
  - Types `EscrowStats`, `JobStats`, `BillingStats` matching the spec JSON.
  - `type RangeKey = '30d' | '90d' | '12m' | 'all'`; `function rangeBounds(key: RangeKey, now: Date): { from?: Date; to: Date }` (presets in VN time, spec §Web); `function rangeQuery(key: RangeKey, now: Date, limit?: number): string`.
  - `function useDashboardStats(key: RangeKey, limit?: number): { escrow: UseQueryResult<EscrowStats>; job: UseQueryResult<JobStats>; billing: UseQueryResult<BillingStats> }` — keys `['dashboard-stats', 'escrow'|'job'|'billing', accountId, key, limit ?? 10]`, `enabled: !!accountId`.
  - `function useRangeKey(): [RangeKey, (k: RangeKey) => void]` — `localStorage` key `prova.dashboard.range`, try/catch, default `'12m'`.
  - `function chartBuckets(monthly: {month: string; [k: string]: string | number}[], series: string[], key: RangeKey, now: Date): { buckets: {label: string; partial: boolean; values: number[]}[]; unit: 'month' | 'year' }` (gap fill, partial flags, yearly above 36 months).
  - `function toChart(b: ReturnType<typeof chartBuckets>, labels: string[]): { result: QueryResult; spec: QuerySpec }` for `AdminChart`.
  - `type RecentRow = { at: string; type: 'asset_purchase'|'asset_sale'|'plan_invoice'; reference: string; amount: string; currency: 'VND'|'AVAX_WEI'; status: string; stripeTest: boolean }`; `function mergeRecent(side: 'buyer'|'seller', sandbox: boolean, escrow?: EscrowStats, billing?: BillingStats): RecentRow[]` newest first, AVAX only when `sandbox`.

- [ ] **Step 1: Failing tests** — `rangeBounds('12m', 2026-11-23T03:00Z)` → `from = 2025-12-01T00:00+07:00`; `rangeBounds('30d', 2026-11-01T17:30Z)` uses the VN day (2 Nov) as today; `rangeQuery('all')` contains `all=true` and no `from`; `chartBuckets` fills gaps, flags partial first/last bucket, switches to years above 36 months; AVAX amounts never pass through `Number` (`mergeRecent` keeps the string); one endpoint rejects → the other two resolve; **account switch in flight**: start A's three requests with pending promises, switch the session to B, resolve A's promises → the hook returns B's state (loading or B data), never A's values (Review Focus 4); `useRangeKey` survives a throwing `localStorage`.
- [ ] **Step 2: Run, FAIL** — `cd apps/web && npx vitest run lib/dashboardStats.test.ts`.
- [ ] **Step 3: Implement.** Check `AdminChart`'s `ColumnType` and `formatCell`: if VND cannot be formatted without admin-only code, extract its `BarChart` into `app/components/shared/MonthlyBarChart.tsx` with `{ buckets; series: string[]; format: (n: number) => string }` and make `AdminChart` use it (admin unchanged visually), and drop `toChart`.
- [ ] **Step 4: Run, PASS.**
- [ ] **Step 5: Commit** — `feat(web): dashboard stats hooks, ranges and chart buckets`.

### Task 6: `SpendingDashboardView` on real data

**Files:**
- Modify: `apps/web/app/components/workspace/SpendingDashboardView.tsx` (replace all sample data; keep the props interface)
- Modify: `apps/web/app/components/workspace/DashboardView.tsx:499` (label VN "Tổng quan chi tiêu" / EN "Spending overview")
- Create: `apps/web/app/components/workspace/DashboardBlocks.tsx` (shared by Tasks 6–8: `KpiTile` with a period tag "trong kỳ"/"in range", "hiện tại"/"now", "toàn thời gian"/"all time" and `as_of` on hover; `BlockState` loading / "Không tải được · Thử lại" calling `refetch`; `JobContractsBlock` with the D2 label; `RecentTable` with a "Stripe test" tag; `RangePicker({ value, onChange, lang })`)
- Test: `apps/web/app/components/workspace/SpendingDashboardView.test.tsx`

**Interfaces:**
- Consumes: Task 5; `formatVND`, `formatAVAX`, `formatDate` (`lib/format.ts`).

- [ ] **Step 0: Invoke frontend-design and impeccable; read `apps/web/DESIGN.md`.**
- [ ] **Step 1: Failing tests** (mock `useDashboardStats`) — Total spent = `buyer.VND.net_spent + paid_vnd`; Gross and Refunded tiles tagged "in range", In escrow and Refund pending tagged "now"; job block shows the D2 label and its value is not in any total; billing failing → its tiles show Retry, escrow tiles render; all zero → empty state "Đăng job đầu tiên"/"Post your first job" and "Xem Marketplace"/"Browse marketplace"; AVAX demo line only for SANDBOX; a Stripe invoice in recent has the tag and is not in Total spent.
- [ ] **Step 2: Run, FAIL** — `npx vitest run app/components/workspace/SpendingDashboardView.test.tsx`.
- [ ] **Step 3: Implement** the client blocks of spec §Dashboard blocks.
- [ ] **Step 4: Run, PASS; `npx tsc --noEmit -p apps/web`; `npx vitest run app/components/workspace`.**
- [ ] **Step 5: Manual + reconciliation** — local stack + `make seed-deliveries`, seeded client; run the buyer reconciliation identity as SQL on the dev DB (port 5433) and compare with the tiles; screenshots light/dark at 375 px and 1280 px.
- [ ] **Step 6: Commit** — `feat(web): client spending overview on real data`.

**→ Stop: owner reviews Phase 3 (UAT).**

## Phase 4 — Web: freelancer Earnings + Financial Report

### Task 7: `EarningsDashboardView`

**Files:**
- Create: `apps/web/app/components/workspace/EarningsDashboardView.tsx`, `EarningsDashboardView.test.tsx`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` — `'earnings': () => import('./EarningsDashboardView')` in `SCREENS` (line 22), `screen(SCREENS['earnings'])`, render branch next to `activeSidebar === 'spending'` (line 1229), `'earnings'` in the list at line 1285, first freelancer sidebar item `{ id: 'earnings', label: VN "Tổng quan thu nhập" / EN "Earnings overview", icon: TrendingUp }`. Default freelancer tab stays `job-recommendations`.

**Interfaces:**
- Consumes: Task 5, `DashboardBlocks.tsx`.

- [ ] **Step 1: Failing tests** — Sales and Paid out "in range", Held and Scheduled "now" from `seller.VND`; Clawed back shown only when > 0, tagged "all time"; chart from `monthly.sales`; job block accepted ("in range") + open ("now") with the D2 label; proposal rate = accepted / sent, `—` when sent is 0; plan cost from `paid_vnd`; empty state "Mở Job Board"/"Open the Job Board" and "Đăng tài sản"/"List an asset"; sidebar has `earnings` for freelancer, not client.
- [ ] **Step 2: Run, FAIL.** **Step 3: Implement.** **Step 4: Run, PASS + tsc.**
- [ ] **Step 5: Manual + seller reconciliation SQL, as Task 6 Step 5, with the seeded freelancer.**
- [ ] **Step 6: Commit** — `feat(web): freelancer earnings overview`.

### Task 8: Financial Report on real data + CSV

**Files:**
- Modify: `apps/web/app/components/workspace/FinancialReportExportView.tsx` (drop sample data; keep props)
- Modify: `apps/web/lib/dashboardStats.ts` (+ tests in `dashboardStats.test.ts`)
- Test: `apps/web/app/components/workspace/FinancialReportExportView.test.tsx`

**Interfaces:**
- Produces: `function buildCsv(rows: RecentRow[]): string` (header `date,type,reference,amount,currency,status`); `function csvCell(text: string): string`; `function downloadCsv(name: string, csv: string): void` (Blob `'﻿' + csv`, `text/csv;charset=utf-8`, object URL revoked after click); `function reportFileName(role: 'client'|'freelancer', from: Date | undefined, to: Date, partial: boolean): string` → `prova-report-<role>-<YYYYMMDD|all>-<YYYYMMDD>[-partial].csv`.

- [ ] **Step 1: Failing tests** — `csvCell` prefixes `'` on `=`, `+`, `-`, `@`, `\t`, `\r`, quotes `,` `"` newline with `"` doubled; `buildCsv` leaves `amount` as plain digits (no prefix, no separators), `date` as `YYYY-MM-DD HH:mm` VN (fixture `2026-10-31T17:30:00Z` → `2026-11-01 00:30`); BOM only in `downloadCsv`; `reportFileName(..., true)` ends in `-partial.csv`; the view fetches with `limit=500`, shows "Chỉ xuất N/M giao dịch gần nhất…" when `recent_total` > rows received and uses the partial name; totals match the dashboard for the same range; button disabled while loading.
- [ ] **Step 2: Run, FAIL.** **Step 3: Implement.** **Step 4: Run, PASS + tsc.**
- [ ] **Step 5: Manual** — download for both roles, open in Excel: Vietnamese text, amount column numeric, partial notice when forced with a small fixture.
- [ ] **Step 6: Commit** — `feat(web): financial report from real stats with CSV export`.

**→ Stop: owner reviews Phase 4 (UAT).**

## Phase 5 — Docs

### Task 9: ADR-061, CLAUDE.md/AGENTS.md, graph

**Files:**
- Create: `docs/decisions/061-role-dashboards.md` (Status: Proposed; D1–D11, the financial definitions by reference to the spec, A1–A4 with the owner's answers)
- Modify: `CLAUDE.md` and `AGENTS.md` — one line: dashboards read `/me/escrow-stats`, `/me/job-stats`, `/billing/stats`; job money shown apart as unpaid (ADR-061). Owner approves the exact line first.
- Run: `graphify update .`

- [ ] **Step 1: Write ADR; owner OK on the CLAUDE.md line; apply to both files.**
- [ ] **Step 2: Full checks** — `bash scripts/go-test.sh <svc> ./...` for escrow-service, job-service, billing-service, api-gateway; `cd apps/web && npx vitest run && npx tsc --noEmit`; `make lint`.
- [ ] **Step 3: `graphify update .`; commit** — `docs(dashboard): ADR-061 role dashboards`; `chore(graphify): update graph after role dashboards`.
- [ ] **Step 4: Push and PR into `main` only when the owner asks.**
