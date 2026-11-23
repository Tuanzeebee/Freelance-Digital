# ADR-061: Role dashboards from per-service stats

- **Status:** Proposed (23/11/2026, code on `feature/role-dashboards`, owner approved the code and A1–A4 on 23/11; awaiting UAT)
- **Context:** spec `docs/superpowers/specs/2026-11-23-role-dashboards-design.md` (rev. 2), plan `docs/superpowers/plans/2026-11-23-role-dashboards.md`. Related: ADR-011 (VietQR real money, wallet demo), ADR-048 (plans, Credits), ADR-053 (post-release claims), ADR-054 (wallet sandbox).

## Context

The client Spending Dashboard and the Financial Report showed hardcoded sample data, and freelancers had no earnings view. Money lives in three services: asset orders in escrow-service, plan invoices and Credits in billing-service, job contracts (no payment state) in job-service.

## Decision

| # | Decision |
|---|---|
| D1 | Each owning service serves one read endpoint: `GET /me/escrow-stats` (escrow), `GET /me/job-stats` (job), `GET /billing/stats` (billing). The web calls them in parallel through the Gateway; each block renders from its own response. No service-to-service call, no fan-out in the Gateway. |
| D2 | Job milestone value is shown apart, labelled "Contract value, not paid through Prova", and never added to spent or earned. |
| D3 | Totals count VND only; `AVAX_WEI` is a separate demo line for SANDBOX viewers, never converted, kept as a string in the browser. |
| D4 | Months are grouped in `Asia/Ho_Chi_Minh`; ranges are half-open `[from, to)` instants. Presets (30/90 days, 12 months, all) are computed in VN time on the web. |
| D5 | Charts: hand-written SVG in `workspace/DashboardWidgets.tsx` (area trend, donut), in the look of the earlier Spending Dashboard the owner preferred; palette in `shared/chartPalette.ts`, shared with AdminChart. CSV: Blob with UTF-8 BOM. No new dependency. |
| D6 | Web only in this round (owner choice, 23/11). |
| D7 | `/me/escrow-summary` is unchanged; its `refunded` counts every refund reason and may differ from the dashboard. |
| D8 | Cash basis: purchase at `funded_at`, refund at `refunds.executed_at`, sale at `completed_at`, payout at `payouts.executed_at`, plan money at `paid_at`, Credits at the commit row. |
| D9 | Plan money counts `rail = 'vietqr'` only. Stripe is test mode (config refuses live keys): listed with a tag, never in totals. |
| D10 | "Refunded" = refunds `dispute_buyer`, `clawback`, `post_release_claim` (the last runs through the same `clawback()`). Refunds of payments that never funded an order (`amount_mismatch`, `wrong_sender`, `late_payment`, `duplicate_payment`, `unmatched`, `license_unavailable`) count nowhere. |
| D11 | Each service reads its whole response in one `REPEATABLE READ, READ ONLY` transaction and returns `as_of`; services are not consistent with each other. |

Field definitions (flow vs snapshot) and the two reconciliation identities are in the spec, section "Financial definitions"; integration tests pin both identities on real Postgres.

### Assumptions (confirmed by the owner, 23/11/2026)

- A1 cash basis (D8) is the wanted meaning. If not, only the queries change (cohort by `created_at`), not the API.
- A2 a `FAILED` refund counts nowhere; a pending dispute refund is read from the `REFUND_PENDING` order.
- A3 per-account VND sums stay below 2^53, so the browser reads them as numbers.
- A4 the reserve-funded part of a clawback does not reduce what the seller earned.

## Consequences

- No migration and no new index: on 50 000 orders over 1 000 accounts the heaviest account (2 000 orders) reads the whole escrow response in about 14 ms; the job response with 2 000 jobs and 2 000 proposals in about 30 ms, every query on the per-account index.
- The three endpoints are behind `RequireAuth` and outside the MCP allowlist (the route guard test walks them). `/billing/*` is limited at the Gateway (60/min per account); escrow and job use their `read` limit.
- The Financial Report fetches up to 500 rows; a cut list says so on the page and in the `-partial` file name.
- Mobile can use the same endpoints later.
