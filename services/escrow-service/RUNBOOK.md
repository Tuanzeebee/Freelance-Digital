# escrow-service / escrow-worker — Runbook

On-call guide for Module 05 (spec: [05_ESCROW_TRANSACTIONS.md](../asset-service/05_ESCROW_TRANSACTIONS.md),
decisions: [ADR-004](../../docs/decisions/004-escrow-dual-rail.md), SePay provider: [ADR-037](../../docs/decisions/037-sepay-bank-transfer-provider.md)).
Kubernetes: `infrastructure/k8s/deployments/{escrow-service,escrow-worker}.yaml`, config
`infrastructure/k8s/configmaps/escrow-config.yaml`, secrets `escrow-secrets` + `blockchain-secrets` (Vault).
Dashboard: Grafana "Freelance Digital - Escrow" (`monitoring/grafana/dashboards/escrow.json`).

## 1. Moving parts

| Component | Role | If it is down |
|---|---|---|
| escrow-service (:8086) | HTTP API: orders on both rails, provider webhook, public proofs, admin money-out queues; consumes the offer projection and blockchain-service outcomes | checkout 5xx via gateway; the bank provider retries webhooks (5xx = retry); events wait in `escrow-service.catalog` / `.payments` |
| escrow-worker (:9090 metrics) | outbox relay, payment expiry (15 s), claim-window auto-complete (1 min), holdback release (5 min), anchoring (`ANCHOR_INTERVAL`), ops gauges | `payment.completed` stops reaching asset-service (no downloads), orders do not expire/complete, holdbacks not released, nothing anchored |
| blockchain-service | wallet-rail verifier (`payment.chain_submitted` → confirmed/rejected), anchor sender | wallet orders stay `AWAITING_PAYMENT` with submission `PENDING`; anchor lag grows. QR rail unaffected |
| asset-service | grants/revokes download entitlements from `payment.completed` / `escrow.refunded` | buyers paid but cannot download until it catches up (events are queued, not lost) |
| RabbitMQ | all async | outbox keeps events in Postgres; every consumer reconnects by itself |
| Redis | rate limits | rate limiting fails open (logged) |

**Invariants never to break during an incident:**
1. No service holds the treasury key. Money leaves only by an admin transferring manually and recording the reference (`mark-executed`).
2. Only verified payments fund an order: a provider-signed webhook, or a chain receipt verified by blockchain-service. A tx hash reported by a buyer never funds anything.
3. `order_events` and `ledger_entries` are append-only (triggers). Never disable them to "fix" data: that breaks the hash chain and the anchored proofs. Corrections are new events or new ledger groups.
4. Every ledger group sums to zero per currency (deferred trigger). A refund can never exceed its payment (`refunds_within_payment`).
5. Anchoring failures never block money. Do not pause the money flow for the anchorer.

## 2. Metrics & alerts

Scraped by Prometheus: escrow-service `/metrics` (HTTP, queue outcomes) and escrow-worker `:9090/metrics`.
The worker reads the ops gauges from Postgres at each scrape, so every replica reports the same values.

| Metric | Meaning |
|---|---|
| `escrow_unmatched_payments` | transfers no order claimed (no/unknown order code): admin queue |
| `escrow_anchor_lag_seconds` | age of the oldest event not yet in an ANCHORED batch (0 = all anchored) |
| `escrow_anchor_batches_failed` | batches currently FAILED (retried every `ANCHOR_RETRY_AFTER`) |
| `escrow_payouts_scheduled`, `escrow_payout_oldest_scheduled_seconds` | seller payouts waiting for manual execution |
| `escrow_refunds_requested`, `escrow_refund_oldest_requested_seconds` | refunds waiting for manual execution |
| `escrow_holdbacks_overdue`, `escrow_claim_windows_overdue` | due > 1 h but not processed: the worker job is stuck |
| `escrow_outbox_backlog` | outbox rows not yet published |
| `escrow_worker_job_runs_total{job,result}`, `escrow_worker_job_items_total{job}` | worker rounds (`expire`, `auto-complete`, `holdback-release`, `anchor`) |
| `escrow_queue_messages_total{routing_key,result}` | consumed events: `ok`, `dropped`, `requeue`, `dead` (→ `escrow-service.dlq`) |
| `escrow_outbox_published_total`, `escrow_outbox_errors_total` | relay throughput / failing rounds |
| `http_requests_total{method,route,status}` | API traffic; webhook route `/api/v1/payments/webhook/:provider` |

Suggested alerts (not provisioned yet; Prometheus has no `rule_files`):

```promql
# Anchor stuck (spec §8)
max(escrow_anchor_lag_seconds) > 3600
# Worker jobs stuck (money not moving on schedule)
max(escrow_holdbacks_overdue) > 0 or max(escrow_claim_windows_overdue) > 0
increase(escrow_worker_job_runs_total{result="error"}[15m]) > 3
# Events not leaving Postgres
max(escrow_outbox_backlog) > 100 or increase(escrow_outbox_errors_total[10m]) > 5
# Webhooks rejected (secret rotated / provider misconfigured / attack)
sum(increase(http_requests_total{route="/api/v1/payments/webhook/:provider",status="401"}[15m])) > 10
# Webhooks stopped during business hours (tune to real traffic)
sum(increase(http_requests_total{route="/api/v1/payments/webhook/:provider",status="200"}[2h])) == 0
# Money-out aging (SLA: execute within 1 business day)
max(escrow_payout_oldest_scheduled_seconds) > 86400 or max(escrow_refund_oldest_requested_seconds) > 86400
# Unmatched money waiting for a human
max(escrow_unmatched_payments) > 0
# Dead letters
increase(escrow_queue_messages_total{result="dead"}[15m]) > 0
```

## 3. Playbooks

### Webhooks stopped / all rejected
- `401 BAD_SIGNATURE` spike: the webhook secret differs from the provider's (`SEPAY_WEBHOOK_SECRET` for `sepay`, `SANDBOX_WEBHOOK_SECRET` for `sandbox`), or the delivery timestamp is more than 300 s from the server clock (SePay re-signs every retry, so a stale timestamp means clock drift or a replayed capture). Rejected webhooks are logged as `AUDIT webhook <provider> rejected` with the gateway-side IP (the app sees the gateway container, not the real caller, until trusted client IP is wired; ADR-037 §6). See "Rotate the SePay webhook secret".
- No webhooks at all: check the provider dashboard and that the gateway route `POST /api/v1/payments/webhook/:provider` is reachable (it is public; only the signature authenticates it).
- 5xx: do not rely on a retry (see the next item: Test mode retried once, ~61 s later). Webhooks are idempotent per `(provider, txn_id)`, so a redelivery, whenever it comes, is safe.
- **Do not count on SePay auto-retry.** The docs promise 8 attempts over ~33 minutes, but in Test mode (02/11/2026, evidence E1) SePay retried **once, ~61 s after the first attempt**, then stopped. Live is unverified (ADR-037 Q17). Any outage of the endpoint longer than ~1 minute therefore needs a **manual Replay** from the SePay delivery log (my.sepay.vn) or reconciliation. Replays and retries keep the same transaction `id`, so they are safe (`duplicate`). Whether a manual Replay is re-signed is not yet verified (experiment E2): a replay of an old delivery signed with its original timestamp would be rejected as stale (`401`) by the 300 s window, so record the outcome of E2 before relying on Replay.
- Money that reached the bank while webhooks were down arrives only if the provider redelivers. There is no automatic statement reconcile yet (ADR-037 D13, separate plan; it is mandatory before real money). Until then, compare the SePay transaction list with `escrow.payments` by hand (see "Daily manual reconciliation").

### Enable SePay Test mode (dev/staging only)
Test mode means SePay's virtual account; no real money. It does **not** permit real money (ADR-037, ADR-011 §3).
1. In my.sepay.vn Test mode, create a webhook: event **Money in** only, JSON, authentication **HMAC-SHA256**, **Auto retry** on, **Skip transactions without payment code off** (our order code `FDA…` is found in the transfer content by escrow itself, not by SePay's `code`). URL `https://<host>/api/v1/payments/webhook/sepay` (public HTTPS; use a tunnel only while testing and close it afterwards).
2. Put the Test secret in the environment of escrow-service (`SEPAY_WEBHOOK_SECRET`; never in git) and set `VIETQR_ACCOUNT_NO` to the account SePay watches. The service refuses to start if the secret is set and `VIETQR_ACCOUNT_NO` is not set explicitly. The dev compose default is the placeholder `0000000000`: override it with the Test-mode bank account number (e.g. the SePay Test account), or every delivery is ignored (`200 ignored`, no funding) because the account does not match. Surrounding whitespace is trimmed.
3. Restart escrow-service. Check: `POST` an unsigned body to the route returns `401 BAD_SIGNATURE` (404 `UNKNOWN_PROVIDER` means the secret did not load). A "Test send" from the dashboard has `id = 0` and returns `400 BAD_PAYLOAD`: that is expected.
4. **Production keeps `SEPAY_WEBHOOK_SECRET` empty** until a new ADR allows real money. The Live secret lives only in Vault and must differ from the Test secret. Nothing in the payload or headers says Test or Live, so the secret is the only separation.

### Rotate the SePay webhook secret
The app accepts one secret at a time, so there is a window in which a delivery signed with the other secret gets `401`. SePay will not reliably retry it (see above). Behaviour of the SePay side during a change (experiment E8) is **not yet verified**.
1. Pick a quiet period and watch `increase(http_requests_total{route=".../:provider",status="401"})`.
2. Change the secret on the SePay side and in escrow-secrets (Vault in production), then restart escrow-service, back to back. Keep the gap as short as you can.
3. Afterwards open the SePay delivery log for the gap and **Replay every failed delivery by hand**. Replays are idempotent per transaction `id`. Caveat (experiment E2, not yet run): a manual Replay may carry its original timestamp and be rejected `401` by the 300 s window. If Replay returns `401`, do not read it as "secret still wrong"; fall back to reconciliation (compare the SePay transaction list with `escrow.payments`).
4. Confirm with one signed test delivery (`200`), then compare the day's SePay transactions with `escrow.payments`.
Do not rely on a ~33-minute auto-retry window to catch the gap.

### IP allowlist for the webhook (production precondition, ADR-037 D10)
The app does not filter IPs; the allowlist of SePay's source IPs sits on the Cloudflare WAF in front of `/api/v1/payments/webhook/sepay`.
- Owner: the production operations lead keeps the list.
- Check the SePay IP page monthly and whenever SePay announces a change.
- Add the new IPs first, remove the old ones afterwards. Never swap in one step.
- Keep a change log (date, IPs added/removed, source, who).
- A wrong allowlist looks like "no webhooks at all" (see above): check WAF events before blaming the app.

### Shared receiving account risk
If the account SePay watches is used for anything besides marketplace orders, every transfer into it produces a webhook. The signature only proves it came from SePay, not that it is a payment for us. Transfers without a recognisable `FDA…` code, or whose code matches no order, become `unmatched` (`GET /admin/payments/unmatched`). Outgoing transfers and other accounts are ignored (`200 {ignored:true}`). Mitigations: use a dedicated account for the platform (open question Q6: whose name the account is under; blocks production), do not turn on "Skip transactions without code", and review `escrow_unmatched_payments` daily.

### Daily manual reconciliation (supplement, not a replacement for D13)
1. List yesterday's incoming transactions in my.sepay.vn (or the bank statement). The webhook `referenceCode` equals the API v2 `reference_number`; the webhook `id` (integer) is **not** the API `id` (a UUID).
2. For each one, check that `escrow.payments` has a row with `provider = 'sepay'` and the same amount and time. A missing row is a lost webhook: Replay it from the SePay delivery log.
3. Check `webhook_success` in the SePay API (0 = SePay did not get a success from us).
4. If you script this against the SePay API, send your own `User-Agent`: SePay's Cloudflare blocks default library agents (`Error 1010`).

### Money does not match
- **Wrong amount / wrong sender / paid twice / paid after expiry with a changed offer**: the order is not funded and a `REQUESTED` refund to the source (the sealed bank account or the sending wallet) is created automatically → `GET /admin/refunds?status=REQUESTED`.
- **Unmatched** (no or unreadable order code): `GET /admin/payments/unmatched`. v1 has **no API** to attach one to an order. Refund it from the bank to the payer shown in the provider record, and keep the provider reference in the ticket.
- Ledger check (must return 0 rows):
  ```sql
  SELECT txn_group, currency, sum(amount) FROM escrow.ledger_entries GROUP BY 1,2 HAVING sum(amount) <> 0;
  ```

### Wallet payment stuck (`chain_submission.status = PENDING`)
- blockchain-service `/health` must show `"payments":"enabled"`; check its logs for RPC errors. RPC calls time out after 15 s and are retried 3× with backoff.
- It needs `PAYMENT_CONFIRMATIONS` (default 3) blocks after the tx. After 30 min it publishes `TX_TIMEOUT` → `REJECTED`.
- A buyer who paid but whose order expired meanwhile is handled by the late-payment rule: accepted if the offer and its price are unchanged, otherwise refunded to the sending wallet.

### Anchor stuck (`escrow_anchor_lag_seconds` > 1 h)
1. blockchain-service `/health` → `"anchors":"enabled"`. If disabled, `ANCHOR_PRIVATE_KEY` is missing. Batches keep accumulating and are anchored once it is set.
2. Logs `anchor batch ... → anchor.failed (reason=...)`:
   - `SEND_FAILED: insufficient funds`: top up the anchor address (gas only; its address is logged at startup as `evidence anchorer 0x...`).
   - `SEND_FAILED: ... dial/timeout`: RPC down.
   - `TX_TIMEOUT`: fees too low or the chain is congested. The next retry reprices from the current base fee.
3. FAILED/PENDING batches are requested again every `ANCHOR_RETRY_AFTER` (default 15 min). No manual action is needed after the cause is fixed. A duplicate anchor tx for the same root is harmless.
4. Check a proof by hand: `python services/escrow-service/scripts/verify_proof.py --api https://<gateway> <order_id> --rpc <your RPC> --anchor-address <anchor address>`.

### Anchor key rotation
Set the new key in Vault (`blockchain-secrets.ANCHOR_PRIVATE_KEY`) and restart blockchain-service. Past proofs stay valid, but their `anchored_by` is the old address. Publish every anchor address with the date range it was used, so verifiers can pass the right `--anchor-address`.

### Payout / refund queue aging (manual money-out, ADR-004 P8)
Refunds have a screen: Prova Admin → Hoàn tiền (`/?v=admin&role=admin&tab=admin-refunds`), which does steps 1, 2 and 4. Payouts still go through the API.
1. `GET /admin/payouts?status=SCHEDULED` / `GET /admin/refunds?status=REQUESTED`. A payout with `account: null` waits for the seller to add a payout account (`409 PAYOUT_ACCOUNT_MISSING`).
2. `GET /admin/{payouts,refunds}/:id/instructions` decrypts the destination. **Every read is logged** in `escrow.pii_access_log`.
3. Transfer by bank (VND), or from the treasury wallet in MetaMask (AVAX).
4. `POST /admin/{payouts,refunds}/:id/mark-executed {"executed_ref": "<bank txn id | tx hash>"}`. This is final. A wrong reference needs a reviewed DB correction, so double-check it before submitting.
5. A dispute refund that is executed moves the order to `REFUNDED` and emits `escrow.refunded`, and asset-service revokes the download.

### Holdbacks / claim windows overdue, orders not expiring
escrow-worker is down or failing: check `escrow_worker_job_runs_total{result="error"}` and the worker logs, then restart. Every job is idempotent and runs once at startup, so a restart catches up.

### Outbox backlog / dead letters
- Backlog: the relay runs in escrow-worker. RabbitMQ down → rows wait and are published in `seq` order after reconnect.
- `escrow-service.dlq`: a message failed twice (a transient error that persisted). It carries `x-original-routing-key` and the error. Fix the cause, then re-publish from the RabbitMQ UI. Handlers dedupe, so replaying is safe.

### A participant says an order's history was altered
Run `verify_proof.py` on the order. Exit 1 means a stored event no longer matches its hash, or no longer matches the root anchored on chain: treat it as a security incident (DB access audit). Exit 2 means some events are not anchored yet.

### Wallet sandbox (ADR-054)
Full demo and operations guide: `docs/runbooks/wallet-sandbox-demo.md`. Kill switch: set `CRYPTO_SANDBOX_ENABLED=false`, remove the three testnet keys and redeploy. A dispatch stuck in `FAILED` after 4 attempts: read `escrow.chain_dispatches.reason`, fund the relayer, then settle by hand.

## 4. Secrets & keys

| Secret | Where | Notes |
|---|---|---|
| `INTERNAL_HMAC_SECRET` | escrow-secrets | same value as api-gateway; identity + step-up (`X-User-AMR`) headers |
| `SANDBOX_WEBHOOK_SECRET` | escrow-secrets | sandbox webhook HMAC; the sandbox webhook and `/dev/*` are served only when `APP_ENV` is explicitly `development` or `test` (unset or empty = off), so production does not need it |
| `SEPAY_WEBHOOK_SECRET` | escrow-secrets | SePay webhook HMAC. **Empty in production** (route off, 404) until a new ADR allows real money. Test secret for dev/staging; the Live secret only in Vault and different from Test |
| `ESCROW_DATA_KEY` | escrow-secrets | AES-256-GCM key sealing payer and seller bank accounts. No rotation in v1. Losing it means refunds to bank payers need the account re-collected by hand |
| `ANCHOR_PRIVATE_KEY` | blockchain-secrets | pays gas for anchor self-transfers only; keep a small balance |
| `QUOTE_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, `FAUCET_PRIVATE_KEY` | blockchain-secrets | ADR-054, testnet only, three separate wallets; never in escrow-service |
| treasury key | **nowhere in the cluster** | held by the admin's wallet (MetaMask); services only know `PAYMENT_TREASURY_ADDRESS` |

## 5. Security scans

Last run 2026-09-29 (Phase 7), toolchain `golang:1.26-alpine` (go1.26.8):
- `govulncheck`: **0 vulnerabilities called** in escrow-service, blockchain-service, api-gateway and packages/go-auth, after upgrading escrow-service to `golang.org/x/text v0.39.0` (GO-2026-5970, reachable via pgx).
- `gosec`: no HIGH or MEDIUM findings. There are 2 LOW `G104` findings: an unchecked `Close()` on AMQP cleanup paths, the same pattern as asset-service.

Re-run:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -v gobin:/go/bin -w /src/services/escrow-service \
  golang:1.26-alpine sh -c 'go install golang.org/x/vuln/cmd/govulncheck@latest && go install github.com/securego/gosec/v2/cmd/gosec@latest \
  && govulncheck ./... && gosec -quiet ./...'
```
