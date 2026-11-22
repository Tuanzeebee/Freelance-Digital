# Role Dashboards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hardcoded client Spending dashboard and Financial Report with real numbers, and add a freelancer Earnings dashboard.

**Architecture:** escrow-service, job-service and billing-service each get one read-only stats endpoint over their own tables. The web calls the three through the Gateway with one react-query `useQuery` each and renders every block from its own response, so one failed call only breaks its own block.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx (services), Next.js 14 + react-query + Tailwind (web), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-role-dashboards-design.md`

**Execution (owner, standing):** native, no subagents; stop after each Phase for owner approval.

## Global Constraints

- No new dependency (Go or npm). Charts reuse `apps/web/app/components/admin/AdminChart.tsx`; CSV is a Blob with a UTF-8 BOM.
- Job milestone money is never added to "spent" or "earned"; its block carries the label VN "Giá trị hợp đồng, chưa thanh toán qua Prova" / EN "Contract value, not paid through Prova".
- Totals count VND only. `AVAX_WEI` is shown on its own "demo" line only when the viewer is SANDBOX, never converted, never parsed with `Number()` (use `formatAVAX(string)`).
- Months are `date_trunc('month', ts AT TIME ZONE 'Asia/Ho_Chi_Minh')`, emitted as `"YYYY-MM"`.
- Range query on every endpoint: `from`, `to` RFC3339; default `to`=now, `from`=`to`−12 months; `all=true` drops `from`; `limit` default 10, max 500. `from > to`, range > 3 years (1096 days), bad value → `400 VALIDATION_ERROR`.
- Snapshot values ignore the range; flow values use it (spec §API lists which is which).
- Not counted anywhere: orders `AWAITING_PAYMENT`/`EXPIRED`/`CANCELLED`; invoices `open`/`expired`/`void`.
- Account only from the signed identity; no parameter selects another account.
- Go: `handler → usecase → repository`; errors wrapped `fmt.Errorf("Type.Method: %w", err)`; parameterized SQL only; test names `TestUsecaseName_Scenario_ExpectedResult`; usecase coverage ≥ 80%.
- Go tests run with `bash scripts/go-test.sh <service> [go test args]` (throwaway Postgres). Never point `TEST_DATABASE_URL` at the dev DB. `go build`/`go vet` may run locally with `export GOPATH="$USERPROFILE/go"`.
- Web tests: `cd apps/web && npx vitest run <path>`.
- Commits: Conventional Commits with service scope, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- UI tasks invoke the frontend-design and impeccable skills first and follow `apps/web/DESIGN.md`.

## Review Focus

1. An order completed at 23:30 VN time on the last day of a month lands in that month, not the next one (UTC would move it). Test in Task 1.
2. One account that is buyer in one order and seller in another, or client on one job and freelancer on another, gets each value on the right side and nothing doubled. Tests in Tasks 1 and 3.
3. `from == to`, or a range entirely in the future, returns `200` with zeros, not an error. Test in Task 1 (shared range parser, copied in Tasks 3 and 4).
4. Switching account in the same tab never shows the previous account's cached numbers: the query key holds the account id. Test in Task 5.
5. CSV cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so Excel does not run them; commas, quotes and newlines are quoted. Test in Task 8.

---

## Phase 1 — escrow-service

### Task 1: escrow stats usecase + repository

**Files:**
- Create: `services/escrow-service/internal/usecase/stats_range.go`, `stats_range_test.go`
- Create: `services/escrow-service/internal/repository/stats.go`
- Modify: `services/escrow-service/internal/usecase/read_usecase.go` (add `Stats` next to `Summary`)
- Test: `services/escrow-service/internal/usecase/stats_integration_test.go` (uses `newEnv`, `e.completed()`, `e.create`, `e.webhook` from `integration_test.go`)

**Interfaces:**
- Produces:
  - `type StatsRange struct { From *time.Time; To time.Time; Limit int }`
  - `func ParseStatsRange(from, to, all, limit string, now time.Time) (StatsRange, error)` returning `ErrValidation`-wrapped errors (use the service's existing validation error from `usecase/errors.go`, the one the handler maps to `400 VALIDATION_ERROR`).
  - `func (s *Store) EscrowStats(ctx context.Context, accountID uuid.UUID, r repository.StatsRange) (*repository.EscrowStats, error)` (repository holds its own `StatsRange{From *time.Time; To time.Time; Limit int}` to keep layers one-way)
  - `func (u *OrderUsecase) Stats(ctx context.Context, viewer Viewer, r StatsRange) (*repository.EscrowStats, error)`
  - JSON shape = spec §`GET /me/escrow-stats`: `buyer`/`seller` maps keyed by currency, `monthly []{month, currency, spent, sales}`, `recent []{order_id, order_code, side, asset_id, currency, amount, status, at}`; amounts are decimal strings; empty slices never `null`.

- [ ] **Step 1: Write failing unit tests for `ParseStatsRange`**

`TestParseStatsRange_Empty_Defaults12Months` (From = now−12 months, To = now, Limit 10) · `TestParseStatsRange_AllTrue_NoFrom` · `TestParseStatsRange_FromAfterTo_Validation` · `TestParseStatsRange_Over1096Days_Validation` · `TestParseStatsRange_BadTime_Validation` · `TestParseStatsRange_LimitOver500_Validation` · `TestParseStatsRange_FromEqualsTo_OK`.

- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service -run TestParseStatsRange ./internal/usecase/` → undefined `ParseStatsRange`.

- [ ] **Step 3: Implement `ParseStatsRange`** in `stats_range.go` (`time.Parse(time.RFC3339, …)`, `strconv.Atoi`). Add `// ponytail: copied in job-service and billing-service; move to packages/ if a fourth service needs it`.

- [ ] **Step 4: Write failing integration tests**

- `TestEscrowStats_BuyerAndSeller_SplitsSidesAndCurrencies`: account A buys order 1 (completed, VND 150000) and sells order 2 (completed); a wallet order for A in `AVAX_WEI`. Assert `buyer.VND.completed == "150000"`, seller values on `seller.VND`, `AVAX_WEI` present under its own key, nothing doubled (Review Focus 2).
- `TestEscrowStats_IgnoresUnpaidExpiredCancelled_NotCounted`.
- `TestEscrowStats_RefundAndHoldback_InRefundedAndHeld`: `refunded` from refunds `REFUNDED`; `held` = seller_net in `CLAIM_WINDOW`/`DISPUTED` + holdbacks `HELD`; `scheduled`/`paid_out` from payouts.
- `TestEscrowStats_MonthBoundaryVN_GroupsInLocalMonth`: set `completed_at` to `2026-10-31T16:30:00Z` (23:30 VN) by UPDATE in the test; assert month `"2026-10"` (Review Focus 1).
- `TestEscrowStats_OtherAccount_SeesNothing`: account B's call returns zeros and empty `recent`.
- `TestEscrowStats_EmptyOrFutureRange_Zeros` (Review Focus 3).
- `TestEscrowStats_RecentLimit_NewestFirst`: `Limit 1` returns one row, the newest; excludes `AWAITING_PAYMENT`/`EXPIRED`/`CANCELLED`.

- [ ] **Step 5: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service -run TestEscrowStats ./internal/usecase/`.

- [ ] **Step 6: Implement `Store.EscrowStats`** in `repository/stats.go`: four parameterized queries in one read-only transaction (`pgx.TxOptions{AccessMode: pgx.ReadOnly}`) — buyer totals per currency, seller totals per currency (reuse the payouts/holdbacks subquery shape of `EscrowSummary` in `reads.go`), monthly (`UNION ALL` of buyer `COMPLETED` by `completed_at` and seller `COMPLETED` seller_net by `completed_at`, grouped by month+currency), recent (`ORDER BY coalesce(completed_at, funded_at, created_at) DESC LIMIT $n`). Flow filters use `($from::timestamptz IS NULL OR ts >= $from) AND ts < $to`. Then `OrderUsecase.Stats` converts the range and wraps errors.

- [ ] **Step 7: Run, expect PASS**; then `bash scripts/go-test.sh escrow-service -cover ./internal/usecase/` and check the new files are covered.

- [ ] **Step 8: EXPLAIN check** — run the four queries with `EXPLAIN` inside the test DB (temporary test or psql on the throwaway DB); if any shows `Seq Scan` on `escrow.orders`, stop and report to the owner before adding an index.

- [ ] **Step 9: Commit** — `feat(escrow-service): add per-account escrow stats with range and months`

### Task 2: escrow handler + Gateway route

**Files:**
- Modify: `services/escrow-service/internal/handler/handler.go` (route next to `/me/escrow-summary` line 66; handler next to `escrowSummary`)
- Test: `services/escrow-service/internal/handler/handler_test.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go:219` (add `"/me/escrow-stats"` to the escrow prefix list)
- Test: `services/api-gateway/internal/proxy/proxy_test.go` (or the existing routing test file), `mcp_guard_test.go` unchanged

**Interfaces:**
- Consumes: `ParseStatsRange`, `OrderUsecase.Stats` (Task 1).
- Produces: `GET /api/v1/me/escrow-stats?from&to&all&limit` → envelope with `EscrowStats`.

- [ ] **Step 1: Failing handler tests** — `TestEscrowStatsHandler_NoIdentity_401`, `TestEscrowStatsHandler_FromAfterTo_400Validation`, `TestEscrowStatsHandler_Valid_200Envelope` (follow how `handler_test.go` builds the app and a signed identity); add the route to any route-table test there (it lists `{"GET", "/api/v1/me/escrow-summary"}`-style rows).
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh escrow-service ./internal/handler/`.
- [ ] **Step 3: Implement** `api.Get("/me/escrow-stats", requireIdentity, read, h.escrowStats)`; handler parses with `ParseStatsRange(c.Query("from"), c.Query("to"), c.Query("all"), c.Query("limit"), time.Now())`, uses `fail(...)` for errors like `escrowSummary`.
- [ ] **Step 4: Failing Gateway test** — `GET /api/v1/me/escrow-stats` with a web token reaches the escrow upstream; without a token → 401. Run `bash scripts/go-test.sh api-gateway ./internal/proxy/` → FAIL.
- [ ] **Step 5: Add the path to the list**; run both suites, expect PASS, including `mcp_guard_test.go` (the route must be refused for an MCP token).
- [ ] **Step 6: Commit** — `feat(escrow-service): expose GET /me/escrow-stats` and `feat(api-gateway): route /me/escrow-stats to escrow-service` (two commits).

**→ Stop: owner reviews Phase 1.**

## Phase 2 — job-service and billing-service

### Task 3: job-service `/me/job-stats`

**Files:**
- Create: `services/job-service/internal/usecase/stats_range.go` (copy of Task 1's, same tests in `stats_range_test.go`, same ponytail comment)
- Create: `services/job-service/internal/repository/stats.go`, `services/job-service/internal/usecase/stats.go`
- Modify: `services/job-service/internal/handler/handler.go` (route near `/me/proposals` line 107) + new handler func in `handler/stats.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go:244` (add `"/me/job-stats"` to the job list)
- Test: `services/job-service/internal/usecase/stats_integration_test.go`, `services/job-service/internal/handler/stats_test.go`, Gateway routing test

**Interfaces:**
- Produces: `func (s *Store) JobStats(ctx, accountID uuid.UUID, r repository.StatsRange) (*repository.JobStats, error)`; `func (u *StatsUsecase) Mine(ctx, v Viewer, r StatsRange) (*repository.JobStats, error)` wired in `cmd` like the other usecases; JSON = spec §`GET /me/job-stats`.
- Definitions (from spec): in progress = job (not deleted) with a contract `signed`; open/closed = `job.jobs.status` without a `signed` contract; contract value = sum of `contract_milestones.amount_vnd` of contracts `signed|completed|terminated`, ranged by `signed_at`; accepted milestone = latest delivery of that milestone has a review `accepted|auto_accepted`, dated by review `at`; open value = milestones of `signed` contracts not accepted; proposals accepted = proposals in range whose `(job_id, freelancer_id)` has a contract `signed|completed|terminated`.

- [ ] **Step 1: Failing integration tests** (seed through the usecases the existing integration tests use: create job, propose, create/send/sign contract, deliver, review):
  - `TestJobStats_ClientAndFreelancerSameAccount_SidesSeparate` (Review Focus 2)
  - `TestJobStats_AcceptedAndAutoAccepted_CountedRevisionNot`
  - `TestJobStats_LatestDeliveryRevisionRequested_NotAccepted`
  - `TestJobStats_SoftDeletedJob_Excluded`
  - `TestJobStats_WithdrawnProposal_CountsSentNotAccepted` (status `withdrawn` still counts as sent in range; never accepted unless a contract exists)
  - `TestJobStats_OtherAccount_SeesNothing`
  - `TestJobStats_MonthBoundaryVN_GroupsInLocalMonth`
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh job-service -run 'TestJobStats|TestParseStatsRange' ./internal/usecase/`.
- [ ] **Step 3: Implement** repository (one read-only tx, parameterized SQL; latest delivery via `DISTINCT ON (contract_id, milestone_seq) … ORDER BY version DESC`), usecase, handler (`asViewer` like `myContracts`), route `api.Get("/me/job-stats", requireIdentity, read, h.myJobStats)`, Gateway path.
- [ ] **Step 4: Handler + Gateway tests** — 401 without identity, 400 on `from > to`, 200 envelope; Gateway routes `/me/job-stats` to job and refuses an MCP token.
- [ ] **Step 5: Run all three suites, PASS; coverage check; EXPLAIN check as in Task 1 Step 8.**
- [ ] **Step 6: Commit** — `feat(job-service): add GET /me/job-stats`, `feat(api-gateway): route /me/job-stats to job-service`.

### Task 4: billing-service `/billing/stats`

**Files:**
- Create: `services/billing-service/internal/usecase/stats_range.go` (copy + tests), `services/billing-service/internal/repository/stats.go`
- Modify: `services/billing-service/internal/usecase/read_usecase.go` (add `Stats`), `services/billing-service/internal/handler/handler.go:47` (`me.Get("/stats", h.stats)`)
- Test: `services/billing-service/internal/usecase/read_usecase_integration_test.go` (extend), `services/billing-service/internal/handler/handler_integration_test.go` (extend)

**Interfaces:**
- Produces: `GET /api/v1/billing/stats` → `{plan_code, paid_vnd, credits_used, monthly []{month, paid_vnd}, recent []{invoice_id, number, plan_code, amount_vnd, paid_at}}`. No Gateway change (`/billing/*` already routed). Not in `mcpAllowlist`; the guard test must still pass.
- Credits used = for each `generation_id` with a `commit` row in range (by commit `created_at`), `−hold.amount`.

- [ ] **Step 1: Failing tests** — `TestBillingStats_PaidOnly_OpenVoidExpiredIgnored`, `TestBillingStats_CommittedCounted_ReleasedNot`, `TestBillingStats_MonthBoundaryVN_GroupsInLocalMonth`, `TestBillingStats_OtherAccount_SeesNothing`, `TestBillingStats_NoAccountRow_Zeros` (account never projected into `billing.accounts` → 200 zeros, `plan_code` `"free"`); handler `TestBillingStatsHandler_FromAfterTo_400Validation`.
- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh billing-service -run 'TestBillingStats|TestParseStatsRange' ./...`.
- [ ] **Step 3: Implement** repository, usecase, handler.
- [ ] **Step 4: Run, PASS; run `bash scripts/go-test.sh api-gateway ./internal/proxy/` to confirm the MCP guard still passes.**
- [ ] **Step 5: Commit** — `feat(billing-service): add GET /billing/stats`.

**→ Stop: owner reviews Phase 2.**

## Phase 3 — Web: client Spending overview

### Task 5: `lib/dashboardStats.ts`

**Files:**
- Create: `apps/web/lib/dashboardStats.ts`, `apps/web/lib/dashboardStats.test.ts`

**Interfaces:**
- Consumes: `api<T>(path)` from `lib/api.ts`, `useSession()` from `lib/session.ts`.
- Produces:
  - Types `EscrowStats`, `JobStats`, `BillingStats` matching the three JSON shapes.
  - `type RangeKey = '30d' | '90d' | '12m' | 'all'`; `function rangeQuery(key: RangeKey, now?: Date): string` → `?from=…&to=…` or `?all=true`.
  - `function useDashboardStats(key: RangeKey, limit?: number): { escrow: UseQueryResult<EscrowStats>; job: UseQueryResult<JobStats>; billing: UseQueryResult<BillingStats> }` — query keys `['dashboard-stats', 'escrow'|'job'|'billing', accountId, key, limit]`, `enabled: !!accountId`.
  - `function useRangeKey(): [RangeKey, (k: RangeKey) => void]` — persisted in `localStorage` key `prova.dashboard.range`, all access in try/catch, default `'12m'`.
  - `function monthlyChart(rows: {month: string; [series: string]: string | number}[], series: string[]): { result: QueryResult; spec: QuerySpec }` — adapter that feeds `AdminChart` (`viz="bar"`), one row per month of the range, missing months filled with 0.
  - `function mergeRecent(side: 'buyer'|'seller', sandbox: boolean, escrow?: EscrowStats, billing?: BillingStats): RecentRow[]` sorted newest first, VND only unless `sandbox`; `RecentRow = { at: string; type: 'asset_purchase'|'asset_sale'|'plan_invoice'; reference: string; amount: string; currency: 'VND'|'AVAX_WEI'; status: string }` (also the CSV row type).

- [ ] **Step 1: Failing tests** — `rangeQuery('30d', fixedNow)` exact string; `rangeQuery('all')` → `?all=true`; `monthlyChart` fills gaps and keeps order; `mergeRecent` merges and sorts, drops `AVAX_WEI` rows when not sandbox; hook with mocked `api`: one endpoint rejects → the other two still resolve; query key changes when the session account changes (Review Focus 4); `useRangeKey` survives a throwing `localStorage`.
- [ ] **Step 2: Run, FAIL** — `cd apps/web && npx vitest run lib/dashboardStats.test.ts`.
- [ ] **Step 3: Implement.** Check `AdminChart`'s `ColumnType` (`'number' | 'text' | …`) and `formatCell` so VND values render with `formatVND`; if `AdminChart` cannot format VND without admin-only code, extract its `BarChart` into `app/components/shared/MonthlyBarChart.tsx` with `{ months: string[]; series: {label: string; values: number[]}[]; format: (n: number) => string }` and make `AdminChart` use it (no visual change to admin).
- [ ] **Step 4: Run, PASS.**
- [ ] **Step 5: Commit** — `feat(web): dashboard stats hooks and chart adapter`.

### Task 6: `SpendingDashboardView` on real data

**Files:**
- Modify: `apps/web/app/components/workspace/SpendingDashboardView.tsx` (replace all sample data; keep the props interface)
- Modify: `apps/web/app/components/workspace/DashboardView.tsx:499` (label VN "Tổng quan chi tiêu" / EN "Spending overview")
- Create: `apps/web/app/components/workspace/DashboardBlocks.tsx` (shared by Tasks 6–7: `KpiTile`, `BlockState` for loading / error with "Không tải được · Thử lại" / "Could not load · Retry" calling `refetch`, `JobContractsBlock` with the D2 label, `RecentTable`, `RangePicker`)
- Test: `apps/web/app/components/workspace/SpendingDashboardView.test.tsx`

**Interfaces:**
- Consumes: Task 5 exports; `formatVND`, `formatAVAX`, `formatDate` from `lib/format.ts`.
- Produces: `DashboardBlocks.tsx` components with props typed on Task 5 types; `RangePicker({ value, onChange, lang })`.

- [ ] **Step 0: Invoke frontend-design and impeccable; read `apps/web/DESIGN.md`.**
- [ ] **Step 1: Failing tests** (mock `useDashboardStats`): total spent = escrow `buyer.VND.completed` + billing `paid_vnd` formatted in VND; job block shows the D2 label and is not in the total; billing call failing → its tiles show Retry, escrow tiles still render; all zero → empty state with "Đăng job đầu tiên" / "Post your first job" and "Xem Marketplace" / "Browse marketplace"; AVAX line hidden for non-SANDBOX, shown with "demo" for SANDBOX.
- [ ] **Step 2: Run, FAIL** — `npx vitest run app/components/workspace/SpendingDashboardView.test.tsx`.
- [ ] **Step 3: Implement** layout from the spec: KPI row → monthly chart (series asset, plan) → job contracts block → jobs counts → AI credits → recent table.
- [ ] **Step 4: Run, PASS; `npx tsc --noEmit -p apps/web`; `npx vitest run app/components/workspace`.**
- [ ] **Step 5: Manual check** — local stack + `make seed-deliveries`, sign in as the seeded client, compare tiles with a hand-run SQL on the dev DB (port 5433); screenshot light and dark at 375px and 1280px.
- [ ] **Step 6: Commit** — `feat(web): client spending overview on real data`.

**→ Stop: owner reviews Phase 3 (UAT).**

## Phase 4 — Web: freelancer Earnings + Financial Report

### Task 7: `EarningsDashboardView`

**Files:**
- Create: `apps/web/app/components/workspace/EarningsDashboardView.tsx`, `EarningsDashboardView.test.tsx`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` — add `'earnings': () => import('./EarningsDashboardView')` to `SCREENS` (line 22), a `screen(SCREENS['earnings'])` const, the render branch next to `activeSidebar === 'spending'` (line 1229), `'earnings'` in the list at line 1285, and the first freelancer sidebar item `{ id: 'earnings', label: VN "Tổng quan thu nhập" / EN "Earnings overview", icon: TrendingUp }`. Default freelancer tab stays `job-recommendations`.

**Interfaces:**
- Consumes: Task 5, `DashboardBlocks.tsx` (Task 6).

- [ ] **Step 1: Failing tests** — paid out / scheduled / held tiles from `seller.VND`; monthly chart from `monthly.sales`; job block shows accepted + open value with the D2 label; proposals rate = accepted / sent (sent 0 → "—", no NaN); plan cost tile from billing; empty state "Mở Job Board" / "Open the Job Board" and "Đăng tài sản" / "List an asset"; the sidebar has `earnings` for freelancer and not for client.
- [ ] **Step 2: Run, FAIL.** **Step 3: Implement.** **Step 4: Run, PASS + tsc.**
- [ ] **Step 5: Manual check as Task 6 Step 5 with the seeded freelancer.**
- [ ] **Step 6: Commit** — `feat(web): freelancer earnings overview`.

### Task 8: Financial Report on real data + CSV

**Files:**
- Modify: `apps/web/app/components/workspace/FinancialReportExportView.tsx` (drop sample data; keep props)
- Modify: `apps/web/lib/dashboardStats.ts` (+ tests in `dashboardStats.test.ts`)
- Test: `apps/web/app/components/workspace/FinancialReportExportView.test.tsx`

**Interfaces:**
- Produces: `function buildCsv(rows: RecentRow[]): string` with header `date,type,reference,amount,currency,status`, rows from `mergeRecent` (client: `'buyer'`, freelancer: `'seller'` plus plan invoices); `function downloadCsv(name: string, csv: string): void` (Blob `'﻿' + csv`, `text/csv;charset=utf-8`, object URL revoked after click). File name `prova-report-<role>-<from>-<to>.csv`.

- [ ] **Step 1: Failing tests** — `buildCsv` starts with BOM only in `downloadCsv` (not in `buildCsv`), quotes `,` `"` and newlines, prefixes `'` on `=`/`+`/`-`/`@` (Review Focus 5); amounts as plain digits (no thousands separators) so spreadsheets read numbers; view uses `useDashboardStats(range, 500)` and shows the same totals as the dashboard for the role; button disabled while loading.
- [ ] **Step 2: Run, FAIL.** **Step 3: Implement.** **Step 4: Run, PASS + tsc.**
- [ ] **Step 5: Manual** — download for both roles, open in Excel, check Vietnamese text and number columns.
- [ ] **Step 6: Commit** — `feat(web): financial report from real stats with CSV export`.

**→ Stop: owner reviews Phase 4 (UAT).**

## Phase 5 — Docs

### Task 9: ADR-061, CLAUDE.md/AGENTS.md, graph

**Files:**
- Create: `docs/decisions/061-role-dashboards.md` (Status: Proposed; context, D1–D7 from the spec, the endpoint list, the job-money label rule)
- Modify: `CLAUDE.md` and `AGENTS.md` — one line under the services table or Kiến trúc: dashboards read `/me/escrow-stats`, `/me/job-stats`, `/billing/stats`; job money shown apart as unpaid (ADR-061). Show the owner the exact line before committing.
- Run: `graphify update .`

- [ ] **Step 1: Write ADR, get owner OK on the CLAUDE.md line, apply it to both files.**
- [ ] **Step 2: Full checks** — `bash scripts/go-test.sh escrow-service ./...`, same for job-service, billing-service, api-gateway; `cd apps/web && npx vitest run && npx tsc --noEmit`; `make lint`.
- [ ] **Step 3: `graphify update .`; commit** — `docs(dashboard): ADR-061 role dashboards` and `chore(graphify): update graph after role dashboards`.
- [ ] **Step 4: Hand over** — push and PR into `main` only when the owner asks.
