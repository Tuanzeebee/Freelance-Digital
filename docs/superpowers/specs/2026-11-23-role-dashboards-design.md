# Role dashboards (client spending, freelancer earnings) — design

Date: 2026-11-23 (rev. 2 after owner review notes) · Branch: `feature/role-dashboards` (from `main` 739d116c) · ADR to write: ADR-061 "Role dashboards from per-service stats"

## Goal

A signed-in client sees what they have spent; a freelancer sees what they have earned. Every number
comes from the database, has one written definition, and nothing on the page says money moved when it
did not. The Financial Report tab uses the same data and exports a CSV.

## Today

- `apps/web/app/components/workspace/SpendingDashboardView.tsx` (client tab `spending`, the client's
  default tab) is all hardcoded sample data ("Logo Design Pack #12", "This Year (2025)").
- `FinancialReportExportView.tsx` (`financial-report`, both roles) is also hardcoded.
- Freelancers have no dashboard. "Earnings & Wallet" (`wallet`) only shows for SANDBOX accounts.
- Where money really is:
  - **Asset orders**: `escrow.orders` (amount, platform_fee, seller_net, status), `escrow.payouts`,
    `escrow.holdbacks`, `escrow.refunds`. `GET /me/escrow-summary` already gives all-time totals per currency.
  - **Plan invoices**: `billing.invoices` (`status='paid'`, `amount_vnd`, `paid_at`, `rail`). Credits are not
    bought with money; they come with the plan period. `billing.credit_transactions` is the credit ledger.
  - **Job contracts**: `job.contract_milestones.amount_vnd`, accepted through `job.delivery_reviews`
    (`accepted` / `auto_accepted`). **No payment state.** Escrow for jobs waits on the NĐ 52/2024 redesign.
- `apps/web/app/components/admin/AdminChart.tsx` draws bar and line charts in hand-written SVG.

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | Each owning service adds one read endpoint; the web calls them in parallel through the Gateway and renders each block from its own response. No Gateway fan-out, no read-model service. | CLAUDE.md: no service → service calls. One service down only breaks its block. |
| D2 | Job money is shown in its own block, labelled "Contract value, not paid through Prova", and is **never** added to "spent" or "earned". | Nothing is paid for job milestones today (owner choice, 23/11). Relabel once job escrow exists. |
| D3 | Totals count VND only. `AVAX_WEI` orders appear on a separate "demo" line, only for SANDBOX accounts, never converted. | ADR-011, ADR-054. |
| D4 | Months are grouped in `Asia/Ho_Chi_Minh`. Range bounds are absolute instants, half-open `[from, to)`. | Users are in Vietnam; 00:30 on 1 Nov VN is 31 Oct in UTC. |
| D5 | Charts reuse `AdminChart`; CSV is built with a Blob plus a UTF-8 BOM. No new dependency. | CLAUDE.md: no dependency without asking. |
| D6 | Web only in this round. Mobile can use the same endpoints later. | Owner choice, 23/11. |
| D7 | `/me/escrow-summary` stays as it is. Its `refunded` counts every refund reason, so it can differ from the new `refunded` (D10) on purpose. | It has callers. |
| D8 | Money flows are **cash basis**: a purchase counts when the order is funded (`funded_at`), a refund when it is executed (`refunds.executed_at`), a sale when the order completes (`completed_at`), a payout when it is paid (`payouts.executed_at`). | Matches when money moved for each party. **Needs owner confirmation (A1).** |
| D9 | Plan spending counts `rail = 'vietqr'` only. Paid Stripe invoices are listed with a "Stripe test" tag and excluded from totals. | `billing-service/internal/config/config.go:63` refuses any non-test Stripe key (ADR-048 R1), so no Stripe payment is real money. |
| D10 | "Refunded" means order money returned: refunds with reason `dispute_buyer`, `clawback` or `post_release_claim` (ADR-053; it runs through the same `clawback()`, `claim_usecase.go:175`). Refunds of payments that never funded an order (`amount_mismatch`, `wrong_sender`, `late_payment`, `duplicate_payment`, `unmatched`, `license_unavailable`) are not spending and not refunds of spending. | They return a payment that never counted (`escrow-service` funds an order only on an exact match). |
| D11 | Each service reads its whole response in one `REPEATABLE READ, READ ONLY` transaction and returns `as_of` (the transaction's `now()`). The three services are not consistent with each other; each block shows its own `as_of` on hover. | One response is internally consistent; cross-service consistency would need D1 to change. |

## Verified from code (rev. 2)

| # | Fact | Evidence |
|---|------|----------|
| V1 | Order states: `AWAITING_PAYMENT → CLAIM_WINDOW|EXPIRED|CANCELLED`, `EXPIRED → CLAIM_WINDOW` (late payment), `CLAIM_WINDOW → COMPLETED|DISPUTED`, `DISPUTED → COMPLETED|REFUND_PENDING|CLAIM_WINDOW`, `REFUND_PENDING → REFUNDED`. `COMPLETED` and `REFUNDED` are terminal. | `escrow-service/internal/usecase/state.go:15-23` |
| V2 | A dispute ends either in `complete` (favor seller) or a **full** refund of `o.Amount` with reason `dispute_buyer`. No split outcome. | `settle_usecase.go:139-163` |
| V3 | Partial and repeated refunds exist: `clawback` on a `COMPLETED` order takes any positive amount, from the holdback first, then the reserve fund. A trigger stops refunds of one payment exceeding it. | `payout_usecase.go:367-412`, `migrations/0003_payouts.up.sql` `refunds_within_payment` |
| V4 | On completion: one `main` payout of `seller_net − holdback_amount` (only if > 0) and one holdback row. On release the holdback becomes `RELEASED` with a `holdback` payout. `holdbacks.amount` is what is still held; `clawed_amount` what was taken from it. | `settle_usecase.go:273-300`, `migrations/0003_payouts.up.sql` |
| V5 | So, per completed order: `seller_net = main payout + (HELD ? holdback.amount : holdback payout) + holdback.clawed_amount`. Holdbacks and payouts exist only for `COMPLETED` orders, and `CLAIM_WINDOW`/`DISPUTED` orders have neither, so "held before completion" and "held after completion" never overlap. | V1 + V4 |
| V6 | A milestone's state comes from its latest delivery's review; once accepted no new delivery is allowed, and only the latest delivery can be reviewed. So "accepted" ⇔ some delivery of that milestone has a review `accepted` or `auto_accepted`. Auto-accept is off for every template today. | `job-service/internal/usecase/delivery.go:58-61, 211-271, 320-322, 428` |
| V7 | Milestone amounts are not edited after signing (application rule; the trigger freezes structure, not amounts). | `job-service/migrations/0018_deliveries.up.sql:60-63` |
| V8 | Every contract has a `proposal_id` (NOT NULL); `signed_at` is set on signing. | `job-service/migrations/0009_contracts.up.sql:8,26` |
| V9 | Credits: `hold` inserts `−cost`, `commit` inserts `0`, `release` inserts `+cost`. | `billing-service/internal/usecase/credit_usecase.go:197,275,277` |

## Assumptions not yet backed by code (owner to confirm)

| # | Assumption | If wrong |
|---|------------|----------|
| A1 | Cash basis (D8) is the wanted meaning of "spent" and "earned". | Switch to cohort basis (by order `created_at`); queries change, API does not. |
| A2 | A `FAILED` refund is either retried as a new `REQUESTED` row or handled by an admin; `FAILED` rows count nowhere. Dispute refunds pending are read from order status `REFUND_PENDING`, so a failed row does not hide them. | A failed clawback would vanish from the buyer's view; add a `refund_failed` field. |
| A3 | Per-account VND sums stay below 2^53 (≈ 9×10^15 ₫), so JSON numbers are exact in the browser. Column caps: milestone ≤ 2×10^9 ₫, 5 per contract. | Switch job/billing money to decimal strings. |
| A4 | The reserve-funded part of a clawback does not reduce what the seller earned (the seller keeps the paid payout). | Seller `clawed_back` would also need the reserve part from the ledger. |

## Financial definitions

All amounts per currency. **Flow** = sum of events whose timestamp is in `[from, to)`. **Snapshot** =
state at `as_of`, ignores the range. The dashboard labels snapshot tiles "hiện tại" / "now".

### Buyer (client)

| Field | Kind | Definition |
|-------|------|------------|
| `spent` (gross) | flow by `funded_at` | `amount` of orders with `funded_at` set (any status after funding) |
| `refunded` | flow by `refunds.executed_at` | refunds `REFUNDED` with a D10 reason, of the buyer's orders |
| `net_spent` | flow | `spent − refunded` (can be below zero in a period that only has refunds) |
| `completed` | flow by `completed_at` | `amount` of orders `COMPLETED` |
| `in_escrow` | snapshot | `amount` of orders `CLAIM_WINDOW` or `DISPUTED` |
| `refund_pending` | snapshot | `amount` of orders `REFUND_PENDING` + `clawback`/`post_release_claim` refunds `REQUESTED` |

Reconciliation (all time, no clawbacks): `spent = in_escrow + completed + refund_pending + refunded`.

### Seller (freelancer)

| Field | Kind | Definition |
|-------|------|------------|
| `sales` | flow by `completed_at` | `seller_net` of orders `COMPLETED` (platform fee already out) |
| `paid_out` | flow by `payouts.executed_at` | payouts `PAID` (main + holdback) |
| `held` | snapshot | `seller_net` of orders `CLAIM_WINDOW`/`DISPUTED` + `holdbacks.amount` where `HELD` |
| `scheduled` | snapshot | payouts `SCHEDULED` |
| `clawed_back` | snapshot (all time) | `sum(holdbacks.clawed_amount)` of the seller's orders (no per-clawback timestamp on the holdback) |

Reconciliation (all time): `sales = paid_out + scheduled + holdbacks HELD + clawed_back`.

### Plan (both roles)

| Field | Kind | Definition |
|-------|------|------------|
| `paid_vnd` | flow by `paid_at` | invoices `paid`, `rail = 'vietqr'` (D9) |
| `credits_used` | flow by commit `created_at` | for each `generation_id` with a `commit` row: `−hold.amount` |
| `plan_code` | snapshot | live subscription's plan, `free` when none |

### Jobs (D2, never money moved)

| Field | Kind | Definition |
|-------|------|------------|
| `contract_value_vnd` (client) | flow by `signed_at` | milestone amounts of the client's contracts with `signed_at` set (`signed`, `completed`, `terminated`) |
| `accepted_value_vnd` (client, freelancer) | flow by review `at` | amount of each milestone with an `accepted`/`auto_accepted` review (V6), dated by that review |
| `open_value_vnd` (freelancer) | snapshot | milestones of `signed` contracts without such a review |
| `proposals_sent` | flow by `created_at` | the freelancer's proposals, any status |
| `proposals_accepted` | flow (same cohort) | of those, the ones a contract with `proposal_id` = it has `signed_at` set. A proposal is **accepted when its contract is signed** (V8); a draft, sent, declined or cancelled contract does not count |
| `contracts_active` | snapshot | the freelancer's contracts `signed` |
| `jobs_open` / `jobs_in_progress` / `jobs_closed` | snapshot | the client's not-deleted jobs: with a `signed` contract → in progress; else by `jobs.status` `open` / `closed` |

**Counted nowhere**: orders that were never funded (`AWAITING_PAYMENT`, `CANCELLED`, `EXPIRED` without
late payment); invoices `open`, `expired`, `void`; refunds `FAILED`; refunds with the D10 reasons.

## Dashboard blocks

**Client (`spending`)**: Total spent = `buyer.VND.net_spent + billing.paid_vnd` · Gross spent and Refunded
(range) · In escrow and Refund pending (now) · Monthly chart: series asset spent, refunded, plan ·
Job contracts block (D2) · Jobs counts (now) · AI Credits used (range) and plan (now) · Recent activity.

**Freelancer (`earnings`)**: Sales and Paid out (range) · Held and Payout scheduled (now) · Clawed back
(all time, shown only if > 0) · Monthly chart: sales · Job contracts block (D2): accepted (range), open
(now) · Proposals sent, accepted, rate (range; `—` when sent is 0) · Active contracts (now) · Plan cost
(range) · Recent sales.

## API

All three endpoints are `GET`, need a signed identity, use the service's existing `read` rate limit,
and answer in the standard envelope. The account comes from the token only.

Query: `from`, `to` RFC3339, half-open `[from, to)`. Defaults: `to` = now, `from` = `to` − 12 months.
`all=true` means no lower bound and must not be combined with `from` (→ 400). `limit` sizes `recent`
(default 10, max 500). `400 VALIDATION_ERROR` on: `from > to`; a range over 1096 days (without
`all`); an unparseable value; `all` other than `true`; `limit` outside 1–500. `from == to` is valid and
returns zeros. An account with no rows → `200`, zeros, empty arrays (never `null`).

Every response has `as_of` (RFC3339) and, next to `recent`, `recent_total` (rows that matched before
`limit`), so the web knows when a list is cut.

### `GET /api/v1/me/escrow-stats` (escrow-service)

```json
{
  "as_of": "RFC3339",
  "buyer":  { "VND": { "spent": "0", "refunded": "0", "net_spent": "0", "completed": "0",
                       "in_escrow": "0", "refund_pending": "0" } },
  "seller": { "VND": { "sales": "0", "paid_out": "0", "held": "0", "scheduled": "0", "clawed_back": "0" } },
  "monthly": [ { "month": "2026-10", "currency": "VND", "spent": "0", "refunded": "0", "sales": "0" } ],
  "recent":  [ { "order_id": "uuid", "order_code": "...", "side": "buyer|seller", "asset_id": "uuid",
                 "currency": "VND", "amount": "0", "status": "COMPLETED", "at": "RFC3339" } ],
  "recent_total": 0
}
```

Amounts are decimal strings (NUMERIC(78,0)). A currency key appears only when the account has orders in
it. `recent.amount` is `amount` for the buyer side and `seller_net` for the seller side; `at` is
`coalesce(completed_at, funded_at)`; only funded orders are listed.

### `GET /api/v1/me/job-stats` (job-service)

```json
{
  "as_of": "RFC3339",
  "client":     { "jobs_open": 0, "jobs_in_progress": 0, "jobs_closed": 0,
                  "contract_value_vnd": 0, "accepted_value_vnd": 0 },
  "freelancer": { "proposals_sent": 0, "proposals_accepted": 0, "contracts_active": 0,
                  "accepted_value_vnd": 0, "open_value_vnd": 0 },
  "monthly":    [ { "month": "2026-10", "client_accepted_vnd": 0, "freelancer_accepted_vnd": 0 } ]
}
```

Both sides are always returned; an account can be both.

### `GET /api/v1/billing/stats` (billing-service; `/billing/*` already reaches billing through the Gateway)

```json
{
  "as_of": "RFC3339",
  "plan_code": "plus",
  "paid_vnd": 0,
  "credits_used": 0,
  "monthly": [ { "month": "2026-10", "paid_vnd": 0 } ],
  "recent":  [ { "invoice_id": "uuid", "number": "...", "plan_code": "plus", "rail": "vietqr|stripe",
                 "amount_vnd": 0, "paid_at": "RFC3339" } ],
  "recent_total": 0
}
```

`recent` lists paid invoices of both rails (Stripe tagged on the web); `paid_vnd` and `monthly` count
`vietqr` only.

### Gateway

Add `/me/escrow-stats` and `/me/job-stats` to the existing prefix lists in
`services/api-gateway/internal/proxy/proxy.go`. They are not added to the MCP allowlist; the existing
route-table guard test must stay green.

### Layers and performance

Per service: handler (parse query, envelope) → usecase (range rules) → repository (parameterized SQL in
one `REPEATABLE READ READ ONLY` transaction, `GROUP BY to_char(ts AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM')`).
No migration expected. Performance is judged on a synthetic load (≥ 50 000 orders / jobs over ≥ 1 000
accounts, the heaviest account ≥ 2 000 rows) with `EXPLAIN (ANALYZE, BUFFERS)`: each query should use the
per-account index and stay under 20 ms for the heaviest account. A sequential scan on a small table is
fine; only a slow query triggers an index proposal, and an index needs owner approval.

## Web

- `apps/web/lib/dashboardStats.ts`: typed fetchers and `useDashboardStats(range)`: one react-query
  `useQuery` per endpoint, key includes the account id and the range, so each block is independent and a
  response for a previous account can never be shown for the current one.
- Range presets (computed in VN time, sent as instants): **30 days** / **90 days** = from 00:00 VN of the
  day N−1 days ago; **12 months** = from 00:00 VN on the 1st of the month 11 months back (12 full buckets,
  the last one partial); **all** = `all=true`.
- Chart buckets: months, with every month in the range present (gaps filled with 0); the first and last
  bucket are marked "một phần" / "partial" when the range cuts them. For **all**, the chart starts at the
  first month with data; above 36 months it groups by year.
- Money: VND as JS numbers (A3) through `formatVND`; `AVAX_WEI` stays a string, formatted with
  `formatAVAX(string)`, never `Number()`.
- `SpendingDashboardView.tsx`: rewritten on real data. Sidebar label "Tổng quan chi tiêu" / "Spending overview".
- `EarningsDashboardView.tsx` (new), sidebar entry `earnings` at the top of the freelancer list, "Tổng quan
  thu nhập" / "Earnings overview". The freelancer default tab stays `job-recommendations`.
- Each tile shows its period: "trong kỳ" / "in range" or "hiện tại" / "now" (or "toàn thời gian" / "all time").
- `FinancialReportExportView.tsx`: same totals for the range and "Download CSV". Rows: client = buyer
  orders + paid invoices; freelancer = seller orders + paid invoices, fetched with `limit=500`. When any
  `recent_total` exceeds what was received, the page says "Chỉ xuất N giao dịch gần nhất; các giao dịch cũ hơn
  trong kỳ chưa có trong file" / "Only the latest N transactions are exported" (no M: `recent_total` counts both sides of an
  account that buys and sells, so it would overstate the report's rows), and the file name ends in
  `-partial`.
- CSV: columns `date, type, reference, amount, currency, status`; `date` as `YYYY-MM-DD HH:mm` VN time;
  `type ∈ asset_purchase | asset_sale | plan_invoice`; `amount` as plain digits, never escaped; every text
  cell that starts with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`; cells with `,`, `"` or newline are
  quoted with `"` doubled.
- Bilingual strings, `apps/web/DESIGN.md`, frontend-design + impeccable skills. Empty states with a next
  action. A failed block shows "Không tải được · Thử lại" / "Could not load · Retry" for that call only.

## Testing

Month-boundary fixtures for every service: `2026-10-31T17:30:00Z` (= 2026-11-01 00:30 VN) must land in
`"2026-11"`, and `2026-10-31T16:59:59Z` (= 23:59:59 VN) in `"2026-10"`. A range `to = 2026-11-01T00:00+07:00`
excludes the first and includes the second.

- **escrow-service**: range rules; each status counted only where the definitions say; full dispute refund;
  partial clawback from the holdback and a second clawback that reaches the reserve; refunds with D10
  reasons ignored; `FAILED` refund ignored; held has no double count (an order in `CLAIM_WINDOW` plus a
  completed one with holdback `HELD`); both reconciliation identities hold on a mixed fixture; buyer and
  seller on one account; account isolation; `recent_total` with `limit`.
- **job-service**: accepted vs revision requested vs auto-accepted; milestone accepted in one month and
  contract signed in another; terminated contract keeps accepted milestones; declined/cancelled contract
  does not accept its proposal; withdrawn proposal counts as sent; soft-deleted job excluded; client and
  freelancer on one account; isolation.
- **billing-service**: paid vietqr counted, paid stripe listed but not counted, open/void/expired ignored;
  committed counted, released and still-held not; isolation; account never projected → zeros, `free`.
- **api-gateway**: the two new paths route to the right upstream and refuse an MCP token.
- **web (Vitest)**: one failed block; account switch while a request for the previous account is still in
  flight; range presets in VN time; chart gap fill, partial marks, yearly grouping above 36 months; AVAX not
  turned into a number; CSV escaping, injection prefix, numeric column untouched, `-partial` file name.
- Manual: `make seed-deliveries`, both roles, numbers compared to hand-run SQL; the reconciliation SQL is
  run on the seeded DB.

Test names follow `TestUsecaseName_Scenario_ExpectedResult`.

## Compatibility

No existing endpoint, response or schema changes. The three endpoints are new; the fields added in
rev. 2 (`as_of`, `recent_total`, buyer `spent`/`net_spent`/`refund_pending`, seller `clawed_back`,
`monthly.refunded`, invoice `rail`) change only the not-yet-built contract. Rev. 1 counted
`REFUND_PENDING` in buyer `in_escrow`; rev. 2 moves it to `refund_pending`.

## Phases (owner approves after each)

1. escrow `/me/escrow-stats` + gateway route
2. job `/me/job-stats` + gateway route, billing `/billing/stats`
3. Web: client Spending overview
4. Web: freelancer Earnings overview + Financial Report CSV
5. ADR-061, CLAUDE.md/AGENTS.md line, `graphify update .`

## Out of scope

Mobile screens; job escrow or any payment for milestones; tax or invoice documents for users; asset
view/traffic analytics (already in `asset-analytics`); comparison with previous period.
