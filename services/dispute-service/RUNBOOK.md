# dispute-service / dispute-worker — Runbook

On-call guide for Module 06 (spec: [06_DISPUTE_VIOLATION.md](../06_DISPUTE_VIOLATION.md),
decisions: [ADR-006](../../docs/decisions/006-dispute-violation.md), policy in force:
[content-policy-v1-draft.md](../../docs/policies/content-policy-v1-draft.md) — **a placeholder, not legally reviewed**).
Kubernetes: `infrastructure/k8s/deployments/{dispute-service,dispute-worker}.yaml`, config
`infrastructure/k8s/configmaps/dispute-config.yaml`, secrets `dispute-secrets` (Vault).
Dashboard: Grafana "Freelance Digital - Disputes" (`monitoring/grafana/dashboards/dispute.json`).
Staff in-app view of the same numbers: `GET /api/v1/staff/metrics`.

## 1. Moving parts

| Component | Role | If it is down |
|---|---|---|
| dispute-service (:8087) | HTTP API (cases, evidence, staff queue/decisions, reports, appeals, timeline, public proof); consumes `escrow.disputed`, AI/integrity results, asset/KYC projections, anchor results | users get 5xx via the gateway; events wait in `dispute-service.{escrow,analysis,projections,anchors}` |
| dispute-worker (:9090 metrics) | outbox relay, deadlines every 10 s (response, analysis, info requests, appeal windows, freeze expiry), anchoring (`ANCHOR_INTERVAL`), ops gauges | **`dispute.resolved` stops reaching escrow (no money moves)**, deadlines stall, nothing anchored |
| ai-service | `ai.dispute_analyzed`, `ai.violation_checked` (advisory only) | cases wait in ANALYZING until `ANALYSIS_TIMEOUT`, then go to a moderator without AI input |
| asset-service | `asset.integrity_checked` (R1/R2/R3); acts on `violation.frozen/unfrozen/enforced/restored` | rules R1–R3 cannot fire, cases go to a moderator; freezes/removals apply when it catches up |
| escrow-service | opens disputes (`escrow.disputed`), moves money on `dispute.resolved`, acts on `violation.enforced/closed/restored`, `seller.risk_tier_raised` | money waits; events are queued, not lost |
| user-service | `account.suspend_requested` | suspension waits in its queue |
| blockchain-service | anchor sender (shared key with escrow, D7) | anchor lag grows; nothing else is affected |
| RabbitMQ | all async | the outbox keeps events in Postgres; consumers reconnect |
| Redis | rate limits (reports, proof, links) | rate limiting fails open (logged) |
| MinIO + ClamAV | evidence storage / scanning | uploads stay pending (503, retry); a file is never accepted unscanned |

**Invariants never to break during an incident:**
1. dispute-service never moves money. Money moves only in escrow, on `dispute.resolved` (or the admin break-glass below).
2. `dispute.resolved` is published once, only when a case reaches CLOSED or FINAL. Never insert it into the outbox by hand while the case is still in APPEAL_WINDOW: the loser can still appeal.
3. AI never decides. Do not "unblock" a backlog by applying AI recommendations in bulk.
4. `case_events`, `decisions`, `evidence_access`, `anchor_leaves` are append-only (triggers). Never disable them: that breaks the hash chain and the anchored proofs. Corrections are new events.
5. Staff who are a party to a case cannot handle it; the initial deciders cannot review its appeal. Do not reassign around these checks with SQL.
6. Anchoring failures never block decisions.

## 2. Metrics & alerts

dispute-service `/metrics`: HTTP and queue outcomes. dispute-worker `:9090/metrics`: job runs, outbox, and ops gauges read from Postgres at each scrape (every replica reports the same values).

| Metric | Meaning |
|---|---|
| `dispute_cases_open{status}` | open cases by status (backlog) |
| `dispute_cases_sla_overdue`, `dispute_cases_oldest_overdue_seconds` | staff cases (IN_REVIEW, AWAITING_APPROVAL, APPEALED, IN_APPEAL_REVIEW) past their SLA |
| `dispute_assets_frozen` | violation cases currently freezing their asset |
| `dispute_ai_decisions_comparable`, `dispute_ai_agreement_ratio` | human decisions with an AI recommendation, and the share that matched it |
| `dispute_anchor_lag_seconds`, `dispute_anchor_batches_failed` | oldest unanchored case event; FAILED batches |
| `dispute_outbox_backlog` | outbox rows not yet published |
| `dispute_worker_job_runs_total{job,result}`, `dispute_worker_job_items_total{job}` | worker rounds (`deadlines`, `anchor`) |
| `dispute_queue_messages_total{routing_key,result}` | consumed events: `ok`, `dropped`, `requeue`, `dead` (→ `dispute-service.dlq`) |
| `dispute_outbox_published_total`, `dispute_outbox_errors_total`, `dispute_ops_scrape_errors_total` | relay throughput / failures; gauge refresh failures |

Suggested alerts (not provisioned; Prometheus has no `rule_files` yet):

```promql
# Staff backlog (REVIEW_SLA 48h)
max(dispute_cases_sla_overdue) > 0
max(dispute_cases_oldest_overdue_seconds) > 86400
# Money not reaching escrow
max(dispute_outbox_backlog) > 50 or increase(dispute_outbox_errors_total[10m]) > 5
# Worker stuck
increase(dispute_worker_job_runs_total{result="error"}[15m]) > 3
absent(up{job="dispute-worker"} == 1)
# AI down (cases fall through to moderators after ANALYSIS_TIMEOUT)
max(dispute_cases_open{status="ANALYZING"}) > 20
# Anchoring
max(dispute_anchor_lag_seconds) > 3600 or max(dispute_anchor_batches_failed) > 0
# Dead letters
increase(dispute_queue_messages_total{result="dead"}[15m]) > 0
# AI drifting from human judgement (review the model, never the humans)
max(dispute_ai_agreement_ratio) < 0.6 and max(dispute_ai_decisions_comparable) > 50
```

## 3. Playbooks

### Staff backlog / SLA overdue
1. Dashboard "Backlog by status": which status is growing?
   - **IN_REVIEW**: not enough moderators. Admins can claim too (`GET /api/v1/staff/queue`). Claims lapse after `CLAIM_TTL` (2 h), so a case held by an absent moderator frees itself.
   - **AWAITING_APPROVAL**: large/AVAX cases need a *second* admin. Make sure at least two admins are on duty who are not parties to the case.
   - **APPEALED / IN_APPEAL_REVIEW**: needs an admin who did not take the initial decision.
2. Never lower `MODERATOR_MAX_VND` or the two-admin rule to clear a backlog; change config only through a reviewed config change.

### AI service down
- Nothing to do in dispute-service: AI is advisory. Cases wait in ANALYZING until `ANALYSIS_TIMEOUT` (30 min) and then go to a moderator without a recommendation. Rules R1–R3 still fire when `asset.integrity_checked` arrives (asset-service, not AI).
- Freezes that rely on similarity (KYC'd rights holder + similarity ≥ 0.95) cannot fire; malware and ≥ 3 independent reports still can.
- Late AI results for a case already in review are stored for the moderator; they never move the case.
- Expect `dispute_ai_decisions_comparable` to stop growing; agreement ratio is not affected.

### escrow does not receive `dispute.resolved` (money stuck)
Symptoms: a case is CLOSED/FINAL but the order is still DISPUTED in escrow.
1. Is the event still in our outbox?
   ```sql
   SELECT seq, routing_key, attempts, created_at, published_at FROM dispute.outbox
   WHERE routing_key = 'dispute.resolved' AND payload->>'case_no' = '<CASE_NO>';
   ```
   - `published_at IS NULL`: the relay is not running (dispute-worker down, RabbitMQ down). Fix and it is delivered in `seq` order. Do not insert a second row.
   - Published: look in escrow — queue `escrow-service.disputes` and `escrow-service.dlq`, and escrow logs for `dispute.resolved`. A message that failed twice is in the escrow DLQ with its error; fix the cause and re-publish it from the RabbitMQ UI. Replay is safe: escrow applies an outcome only to a DISPUTED order and drops it otherwise (logged as permanent).
2. **Break-glass** only if the event cannot be delivered and the buyer/seller is harmed by waiting: an escrow admin applies the outcome recorded in our decision:
   `POST /api/v1/admin/orders/:order_id/resolve {"outcome": "favor_buyer" | "favor_seller"}`.
   Take the outcome from `dispute.decisions` (latest row for the case, `stage='appeal'` if any) — never from memory or a ticket. If the original event arrives later, escrow drops it (order no longer DISPUTED, logged as permanent); that is expected. Record the case number in the incident ticket.
3. No money API exists in dispute-service, by design. Do not add one under pressure.

### System disputes (R7) stuck in APPEAL_WINDOW
Expected: a refund triggered by a confirmed violation waits until the violation itself is CLOSED/FINAL (rechecked every minute). Check the parent (`parent_case_id`): if it is APPEALED/IN_APPEAL_REVIEW, the children wait for the appeal decision. If the violation is overturned, the children are WITHDRAWN and escrow returns those orders to their normal claim window.

### Outbox backlog / dead letters
- Backlog: the relay runs in dispute-worker. RabbitMQ down → rows wait and go out in order on reconnect.
- `dispute-service.dlq`: a consumed message failed twice. It carries `x-original-routing-key` and the error. Fix the cause, then re-publish from the RabbitMQ UI. Handlers dedupe by event id, so replay is safe. Messages about unknown cases or assets are dropped (`result="dropped"`), not dead-lettered.

### Freezes
- A freeze lasts at most `FREEZE_MAX` (7 days). If no decision is made by then, the worker lifts it (`violation.unfrozen`) and escalates the case. That is the safety net, not a failure.
- To lift a freeze early, decide the case (reject the report). There is no "unfreeze" endpoint.
- Asset still off sale after an unfreeze: check asset-service consumed `violation.unfrozen` (its DLQ). The asset is relisted only if it was listed before the freeze.

### Anchor stuck (`dispute_anchor_lag_seconds` > 1 h or FAILED batches)
Same anchor key and sender as escrow (blockchain-service, D7) — follow escrow RUNBOOK "Anchor stuck" (health, gas balance, RPC). FAILED/PENDING batches are re-requested every `ANCHOR_RETRY_AFTER` (15 min); no manual action after the cause is fixed.
Check a case by hand:
`python services/dispute-service/scripts/verify_proof.py --api https://<gateway> <CASE_NO> --rpc <your RPC> --anchor-address <anchor address>`.
Exit 1 = a stored event no longer matches its hash or the anchored root: treat as a security incident (DB access audit). Exit 2 = not anchored yet.

### A suspended seller wins the appeal (manual unsuspend)
Suspension (`account.suspend_requested`, user-service) is sent only after the violation is CLOSED/FINAL, so an appeal decided in the seller's favour after that does **not** unsuspend automatically, and there is no unsuspend API in v1. An admin with a ticket:
```sql
-- user-service DB; restores login. Use 'pending_profile' if the seller never finished a profile.
UPDATE accounts SET status = 'active', updated_at = NOW() WHERE id = '<seller_id>' AND status = 'suspended';
```
Strikes were already revoked by the appeal, and the seller tier was sent to escrow (`violation.restored`).

### Rotating the policy version (the legal text arrives)
1. Add the reviewed document as a **new file** (e.g. `docs/policies/content-policy-v1.md`). Never edit `content-policy-v1-draft.md`: decisions already point to its hash.
2. New migration inserting `('v1', 'repo:docs/policies/content-policy-v1.md', decode('<sha256 of the LF-normalized file>','hex'), '<effective_from>')`.
   Hash: `python -c "import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],'rb').read().replace(b'\r\n',b'\n')).hexdigest())" <file>`.
3. `TestPolicy_InForceVersionMatchesItsDocument` fails if the hash and file disagree.
4. Cases keep the version they were opened with; new cases from `effective_from` get the new one.

### A participant says a case's history was altered
Run `verify_proof.py` on the case (above). The party timeline `GET /api/v1/cases/:case_no/timeline` shows the same events with readable summaries.

## 4. Secrets & keys

| Secret | Where | Notes |
|---|---|---|
| `INTERNAL_HMAC_SECRET` | dispute-secrets | same value as api-gateway; identity headers |
| `DISPUTE_DATA_KEY` | dispute-secrets | AES-256-GCM key sealing evidence files and guest reporter emails; also derives the HMAC key for email/IP rate limits and staff evidence links. No rotation in v1. **Losing it means losing all evidence content.** |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | dispute-secrets | buckets `dispute-staging` (1-day lifecycle) and `dispute-evidence` (private, ciphertext only) |
| `SMTP_*` | dispute-secrets | guest report verification links; never log the links or the emails |
| `ANCHOR_PRIVATE_KEY` | blockchain-secrets | shared with escrow; gas only |

## 5. Security scans

Last run 2026-10-01 (Phase 9), toolchain `golang:1.26-alpine`:
- `govulncheck`: **0 vulnerabilities called** (4 in imported packages and 35 in required modules are not reachable).
- `gosec`: no HIGH or MEDIUM findings; 2 LOW `G104` (unchecked `Close()` on AMQP cleanup paths, same as escrow/asset).

Re-run (the `gobin` volume holds both tools; mount the whole repo because `go-auth` is a `replace` to `../../packages`):

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -v gobin:/gobin -w /src/services/dispute-service \
  golang:1.26-alpine sh -c '/gobin/govulncheck ./... && /gobin/gosec -quiet ./...'
```
