# Role dashboards (client spending, freelancer earnings) — design

Date: 2026-11-23 · Branch: `feature/role-dashboards` (from `main` 739d116c) · ADR to write: ADR-061 "Role dashboards from per-service stats"

## Goal

A signed-in client sees what they have spent; a freelancer sees what they have earned. Every number
comes from the database, and nothing on the page says money moved when it did not. The Financial
Report tab uses the same data and exports a CSV.

## Today

- `apps/web/app/components/workspace/SpendingDashboardView.tsx` (client tab `spending`, the client's
  default tab) is all hardcoded sample data ("Logo Design Pack #12", "This Year (2025)").
- `FinancialReportExportView.tsx` (`financial-report`, both roles) is also hardcoded.
- Freelancers have no dashboard. "Earnings & Wallet" (`wallet`) only shows for SANDBOX accounts.
- Where money really is:
  - **Asset orders**: `escrow.orders` (amount, platform_fee, seller_net, status), `escrow.payouts`,
    `escrow.holdbacks`, `escrow.refunds`. `GET /me/escrow-summary` already gives all-time totals per currency.
  - **Plan invoices**: `billing.invoices` (`status='paid'`, `amount_vnd`, `paid_at`). Credits are not bought
    with money; they come with the plan period. `billing.credit_transactions` is the credit ledger.
  - **Job contracts**: `job.contract_milestones.amount_vnd`, accepted through `job.delivery_reviews`
    (`accepted` / `auto_accepted`). **No payment state.** Escrow for jobs waits on the NĐ 52/2024 redesign.
- `apps/web/app/components/admin/AdminChart.tsx` draws bar and line charts in hand-written SVG.

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | Each owning service adds one read endpoint; the web calls them in parallel through the Gateway and renders each block from its own response. No Gateway fan-out, no read-model service. | CLAUDE.md: no service → service calls. One service down only breaks its block. Volumes are small and the indexes exist. |
| D2 | Job money is shown in its own block, labelled "Contract value, not paid through Prova", and is **never** added to "spent" or "earned". | Nothing is paid for job milestones today (owner choice, 23/11). Relabel once job escrow exists. |
| D3 | Totals count VND only. `AVAX_WEI` orders appear on a separate "demo" line, only for SANDBOX accounts, never converted. | ADR-011, ADR-054. |
| D4 | Months are grouped in `Asia/Ho_Chi_Minh`. | Users are in Vietnam; a 23:30 order must land in the right month. |
| D5 | Charts reuse `AdminChart`; CSV is built with a Blob plus a UTF-8 BOM. No new dependency. | CLAUDE.md: no dependency without asking; none is needed. |
| D6 | Web only in this round. Mobile can use the same endpoints later. | Owner choice, 23/11. |
| D7 | `/me/escrow-summary` stays as it is. | It has callers; the new endpoint adds ranges and months. |

## Metrics

### Client (`spending`)

| Block | Value | Source |
|-------|-------|--------|
| Total spent (VND) | asset orders `COMPLETED` (amount) + plan invoices `paid` | escrow + billing |
| Held in escrow | orders `CLAIM_WINDOW`, `DISPUTED`, `REFUND_PENDING` (amount) | escrow |
| Refunded | refunds `REFUNDED` | escrow |
| Monthly spend chart | per month: asset (completed by `completed_at`) and plan (by `paid_at`) as two series | escrow + billing |
| Job contracts (D2) | value of signed contracts (sum of milestones of contracts in `signed`, `completed`, `terminated`); value of accepted milestones | job |
| Jobs | count `open`, in progress (open/closed job with a `signed` contract), `closed` | job |
| AI Credits | credits used in the range, current plan | billing |
| Recent activity | last 10 of: asset orders (any status except `AWAITING_PAYMENT`/`EXPIRED`/`CANCELLED`) and paid invoices, merged by date on the web | escrow + billing |

### Freelancer (new `earnings` tab)

| Block | Value | Source |
|-------|-------|--------|
| Paid out | payouts `PAID` | escrow |
| Payout scheduled | payouts `SCHEDULED` | escrow |
| Held | seller_net of orders in `CLAIM_WINDOW`/`DISPUTED` + holdbacks `HELD` | escrow |
| Monthly sales chart | seller_net of `COMPLETED` orders by `completed_at` | escrow |
| Job contracts (D2) | accepted milestone value; value of milestones still open on `signed` contracts | job |
| Proposals | sent (in range), accepted (a contract was signed with this freelancer for that job), rate | job |
| Active contracts | count `signed` | job |
| Plan cost | plan invoices `paid` (so net earnings can be read) | billing |
| Recent activity | last 10 sales (payout state shows in the tiles) | escrow |

**Counted nowhere**: orders in `AWAITING_PAYMENT`, `EXPIRED`, `CANCELLED`; invoices `open`, `expired`, `void`.

**Credits used** = for each `generation_id` with a `commit` row, minus the `hold` amount. Released holds
are not counted.

**Accepted milestone** = a milestone whose latest delivery has a review with decision `accepted` or
`auto_accepted`; it is dated by that review's `at`.

## API

All three endpoints are `GET`, need a signed identity, use the service's existing `read` rate limit,
and answer in the standard envelope. The account comes from the token only; no path or query parameter
selects another account.

Query: `from`, `to` as RFC3339. Defaults: `to` = now, `from` = `to` − 12 months. `from` absent with
`all=true` means all time. `limit` sizes `recent` (default 10, max 500). Errors: `from > to`, a range over 3 years, or an unparseable value →
`400 VALIDATION_ERROR`. An account with no rows → `200` with zeros and empty arrays.

### `GET /api/v1/me/escrow-stats` (escrow-service)

```json
{
  "buyer":  { "VND": { "completed": "0", "in_escrow": "0", "refunded": "0" }, "AVAX_WEI": { ... } },
  "seller": { "VND": { "paid_out": "0", "scheduled": "0", "held": "0", "sales": "0" }, "AVAX_WEI": { ... } },
  "monthly": [ { "month": "2026-10", "currency": "VND", "spent": "0", "sales": "0" } ],
  "recent":  [ { "order_id": "uuid", "order_code": "...", "side": "buyer|seller", "asset_id": "uuid",
                 "currency": "VND", "amount": "0", "status": "COMPLETED", "at": "RFC3339" } ]
}
```

Amounts are decimal strings (NUMERIC(78,0)), as in `/me/escrow-summary`. `AVAX_WEI` keys appear only
when the account has such orders; the web shows them only for SANDBOX accounts. Snapshot totals
(`in_escrow`, `held`, `scheduled`) are the current state and ignore the range; flow totals
(`completed`, `refunded`, `paid_out`, `sales`, `monthly`) use it.

### `GET /api/v1/me/job-stats` (job-service)

```json
{
  "client":     { "jobs_open": 0, "jobs_in_progress": 0, "jobs_closed": 0,
                  "contract_value_vnd": 0, "accepted_value_vnd": 0 },
  "freelancer": { "proposals_sent": 0, "proposals_accepted": 0, "contracts_active": 0,
                  "accepted_value_vnd": 0, "open_value_vnd": 0 },
  "monthly":    [ { "month": "2026-10", "client_accepted_vnd": 0, "freelancer_accepted_vnd": 0 } ]
}
```

Both sides are always returned; an account can be both. Soft-deleted jobs are excluded.
Range: `contract_value_vnd` by contract `signed_at`; `accepted_value_vnd` and `monthly` by review `at`;
`proposals_sent` by proposal `created_at`, and `proposals_accepted` counts those of them that got a
contract. Job counts, `contracts_active` and `open_value_vnd` are the current state.

### `GET /api/v1/billing/stats` (billing-service; `/billing/*` already reaches billing through the Gateway)

```json
{
  "plan_code": "plus",
  "paid_vnd": 0,
  "credits_used": 0,
  "monthly": [ { "month": "2026-10", "paid_vnd": 0 } ],
  "recent":  [ { "invoice_id": "uuid", "number": "...", "plan_code": "plus", "amount_vnd": 0, "paid_at": "RFC3339" } ]
}
```

### Gateway

Add `/me/escrow-stats` and `/me/job-stats` to the existing prefix lists in
`services/api-gateway/internal/proxy/proxy.go`. They are not added to the MCP allowlist; the existing
route-table guard test must stay green.

### Layers

Per service: handler (parse and validate query, envelope) → usecase (range defaults and limits) →
repository (one SQL per section, `GROUP BY date_trunc('month', ts AT TIME ZONE 'Asia/Ho_Chi_Minh')`,
parameterized). Errors wrapped with context. No migration expected; if `EXPLAIN` on seeded data shows
a sequential scan on a user-sized table, stop and propose the index before adding it.

## Web

- `apps/web/lib/dashboardStats.ts`: typed fetchers for the three endpoints and a
  `useDashboardStats(range)` hook: one react-query `useQuery` per endpoint (key includes the account
  id and the range), so each result is independent and one failure does not hide the others.
- `SpendingDashboardView.tsx`: rewritten on real data (KPI row → monthly chart → job contracts block
  with the D2 label → recent activity). Sidebar label "Tổng quan chi tiêu" / "Spending overview".
- `EarningsDashboardView.tsx` (new): freelancer layout from the metrics table. New sidebar entry
  `earnings` at the top of the freelancer list, "Tổng quan thu nhập" / "Earnings overview". The
  freelancer default tab stays `job-recommendations`.
- Range picker: 30 days / 90 days / 12 months / all time. The choice is kept per viewer in
  `localStorage` (wrapped in try/catch).
- `FinancialReportExportView.tsx`: shows the same totals for the chosen range and a "Download CSV"
  button. CSV columns: `date, type (asset_purchase|asset_sale|plan_invoice), reference, amount, currency, status`.
  Rows come from the `recent` lists fetched with a larger limit: the three endpoints accept
  `limit` (default 10, max 500) for this.
- Money formatted with `Intl.NumberFormat('vi-VN')` + "₫". Bilingual strings like the rest of the
  workspace. Follows `apps/web/DESIGN.md`; UI work uses the frontend-design and impeccable skills.
- Empty states with a next action: client "Post your first job" / "Browse marketplace"; freelancer
  "Open the Job Board" / "List an asset".
- A block whose endpoint failed shows "Could not load · Retry" and retries only that call.

## Testing

- **escrow-service**: usecase unit tests (range defaults, `from > to`, > 3 years, `all=true`); repository
  integration tests on the test DB with orders in every status, both currencies, a refund, a payout
  `PAID` and `SCHEDULED`, a holdback, an order at 23:30 on the last day of a month (VN time); a test that
  account A's call never includes account B's rows. Usecase coverage ≥ 80%.
- **job-service**: same shape; contracts in each status, a milestone accepted then a later revision
  request on another milestone, auto-accept, soft-deleted job, a withdrawn proposal.
- **billing-service**: paid / open / void invoices; a generation committed and one released.
- **api-gateway**: the three paths route to the right upstream; the MCP guard test passes.
- **web (Vitest)**: hook keeps two blocks when the third call fails; Spending and Earnings views render
  empty states and the D2 label; AVAX line hidden for non-SANDBOX; CSV builder (BOM, escaping of commas
  and quotes, column order).
- Manual: `make seed-deliveries`, open both roles locally, compare numbers to SQL run by hand.

Test names follow `TestUsecaseName_Scenario_ExpectedResult`.

## Phases (owner approves after each)

1. escrow `/me/escrow-stats` + gateway route
2. job `/me/job-stats` + gateway route, billing `/billing/stats`
3. Web: client Spending overview
4. Web: freelancer Earnings overview + Financial Report CSV
5. ADR-061, CLAUDE.md/AGENTS.md line, `graphify update .`

## Out of scope

Mobile screens; job escrow or any payment for milestones; tax or invoice documents for users; asset
view/traffic analytics (already in `asset-analytics`); comparison with previous period.
