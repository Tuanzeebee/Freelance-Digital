# asset-service / asset-worker — Runbook

On-call guide for Module 03 (spec: [03_ASSET_MANAGEMENT.md](03_ASSET_MANAGEMENT.md)).
Kubernetes manifests: `infrastructure/k8s/deployments/{asset-service,asset-worker,asset-infra}.yaml`,
config `infrastructure/k8s/configmaps/asset-config.yaml`, secrets `asset-secrets` (Vault).

## 1. Moving parts

| Component | Role | If it is down |
|---|---|---|
| asset-service (:8082) | HTTP API, applies `detection.completed` / `registry.*` / `payment.completed` | API 5xx via gateway; events wait in `asset-service.status` |
| asset-worker (:9090 metrics) | `asset.process` / `asset.finalize`, outbox relay, search-sync, sweep, hourly rollup | uploads stay `PENDING`, events stay in `asset_outbox`, listings not indexed |
| blockchain-service | signs attestations, verifies `register()` receipts | `register-params` answers 202 forever; `REGISTERING` does not complete |
| ai-service | similarity detection | assets go `DETECTING` → `FAILED`; the sweep retries every 15 min |
| MinIO | staging + encrypted originals | upload/download fail; worker retries then requeues |
| ClamAV | malware scan | worker retries (backoff), then the job requeues — nothing passes unscanned |
| Meilisearch | `/assets/search` | search → `503 SEARCH_UNAVAILABLE`; browse (Postgres) still works |
| RabbitMQ | all async | outbox keeps events; every consumer reconnects by itself |
| Redis | list cache, rate limit, download tokens, view counters | rate limit fails open, downloads fail, analytics pause |

**Invariants never to break during an incident:** an asset reaches `REGISTERED` only via
a verified receipt (`registry.confirmed`); originals are only readable through
`/downloads/:token`; no one sends `register()` for a seller; nothing skips ClamAV.

## 2. Metrics & alerts

Scraped by Prometheus (`monitoring/prometheus/prometheus.yml`): asset-service `/metrics`,
asset-worker `:9090/metrics`, RabbitMQ `:15692` (queue depth).

| Metric | Meaning |
|---|---|
| `asset_queue_messages_total{routing_key,result}` | consumed events: `ok`, `dropped` (permanent error), `requeue`, `dead` (→ DLQ) |
| `asset_queue_handle_seconds{routing_key}` | handler latency; `asset.process` = bundle pipeline |
| `asset_outbox_published_total`, `asset_outbox_errors_total` | relay throughput / failing rounds |
| `asset_clamav_errors_total`, `asset_malware_detected_total` | scanner errors vs detections; `asset_malware_detected_total` also counts heuristic rejections (reason prefix `HEURISTIC:`, e.g. encrypted/over-limit/macro files), not only confirmed malware |
| `asset_detection_verdicts_total{verdict}` | ai-service verdicts (`ERROR` = AI failing) |
| `http_requests_total{method,route,status}`, `http_request_duration_seconds` | API traffic |
| `rabbitmq_queue_messages_ready{queue=...}` | backlog per queue (RabbitMQ plugin) |

Suggested alerts:

```promql
# Outbox relay failing (RabbitMQ unreachable / auth) — events are piling up in Postgres
increase(asset_outbox_errors_total[10m]) > 5
# Messages going to the DLQ
increase(asset_queue_messages_total{result="dead"}[15m]) > 0
# ClamAV unhealthy
increase(asset_clamav_errors_total[10m]) > 3
# AI failing
increase(asset_detection_verdicts_total{verdict="ERROR"}[30m]) > 5
# Pipeline slow (p95 of bundle processing)
histogram_quantile(0.95, sum by (le) (rate(asset_queue_handle_seconds_bucket{routing_key="asset.process"}[15m]))) > 120
# Backlog
rabbitmq_queue_messages_ready{queue=~"asset-worker.jobs|asset-service.status|blockchain-service.registrar"} > 100
```

## 3. Playbooks

### MinIO down / full
- Symptoms: `POST /assets` 5xx (presign), worker logs `storage:` errors, downloads fail.
- Uploads already in `PENDING` resume automatically: the job is requeued. Check `kubectl -n freelance get pods -l app=minio`, PVC usage (`asset-originals` grows; staging expires after 1 day).
- After restore, nothing to replay. Multipart uploads older than 24h are aborted by the sweep (`DRAFT → ABANDONED`).

### ClamAV down / signatures loading
- Symptoms: `asset_clamav_errors_total` rising, uploads stuck in `PENDING`.
- clamd needs 1–3 min and ~1.2 GB RAM at start. If OOMKilled, raise the memory limit.
- Jobs requeue; nothing is marked clean without a scan. Uploads in `PENDING` for > 24h become `UPLOAD_FAILED TIMEOUT` (seller re-uploads).

### Meilisearch down / index lost
- Search returns 503 `SEARCH_UNAVAILABLE` (the FE shows it); browse keeps working.
- Rebuild from Postgres (source of truth) once it is back:
  ```bash
  kubectl -n freelance exec deploy/asset-worker -- /asset-worker reindex
  # compose: docker compose exec asset-worker /asset-worker reindex
  ```

### RabbitMQ restarted / down
- The API keeps accepting writes: events land in `asset_outbox` and are relayed when the broker returns (`asset_outbox_errors_total` shows the gap).
- asset-service, asset-worker and blockchain-service reconnect by themselves (redial + rebind, backoff ≤ 30s). Verify: `rabbitmqctl list_consumers` shows `asset-service.status`, `asset-worker.jobs`, `asset-worker.search`, `blockchain-service.registrar`.
- In-flight messages are redelivered; all handlers are idempotent (CAS transitions, `processed_events`).

### Dead-letter queue (`asset-service.dlq`)
- A message that failed twice lands here with headers `x-original-exchange`, `x-original-routing-key`, `x-error`.
- Fix the cause, then re-publish from the RabbitMQ UI (Queues → `asset-service.dlq` → Get messages → publish to the original exchange/routing key), or move with the shovel plugin. Replays are safe (idempotent).

### Uploads stuck in `PENDING` / `DETECTING`
- Normal timing: small bundle PENDING→DETECTING ≈ 1 s, →PASSED ≈ 3 s (dev, 2026-09-28); large bundles scale with ClamAV/AI time.
- Check the pipeline is running: `asset-worker`, `clamav`, `ai-service` (dev: `make up-assets`), and that ai-service logs `detection consumer bound` (needs `RABBITMQ_URL`).
- Check queues have consumers: `rabbitmqctl list_queues name messages_ready consumers` → `asset-worker.jobs`, `ai-service.detection`, `asset-service.status`.
- Lost messages self-heal: the sweep (every 10 min) re-sends `asset.process` for PENDING > 10 min and `asset.uploaded` for DETECTING > 30 min. To force it now, restart asset-worker (the sweep runs at start).
- An exchange with `publish_in` > `publish_out` in the RabbitMQ UI means messages were dropped as unroutable (a queue/binding was missing when they were published).

### ai-service down → assets `FAILED`
- `detection.completed` with verdict `ERROR` moves the asset to `FAILED`; its bundle stays in staging.
- asset-worker's sweep (every 10 min) re-queues detection for `FAILED` assets older than 15 min (`FAILED → DETECTING`, fresh `bundle_url`). No action needed once ai-service is healthy.

### Attestation expired / `register-params` keeps returning 202
- Attestations live 30 min. When fewer than 2 min remain, `register-params` returns 202 and asks blockchain-service to sign again; the FE polls.
- 202 forever ⇒ first `curl blockchain-service:8083/health`: `"registrar":"disabled"` means `ASSET_REGISTRY_ADDRESS` / `REGISTRAR_PRIVATE_KEY` are unset (e.g. a bare `go run ./`), so nothing signs. Otherwise blockchain-service is not consuming: check its pod/logs and the `blockchain-service.registrar` backlog; check `REGISTRAR_PRIVATE_KEY` has `REGISTRAR_ROLE` on the contract.

### Stuck in `REGISTERING`
- blockchain-service polls for the receipt (every 3s, up to 30 min) and publishes `registry.confirmed` with `TX_REVERTED` / `WRONG_CONTRACT` / `NOT_THIS_ASSET` / `TX_TIMEOUT` on failure → the asset returns to `PASSED` and the seller can retry.
- Check the tx on Snowtrace. Never set `REGISTERED` by hand: re-publish the seller's `registry.tx_submitted` (same payload) instead.

### Moderation backlog (`HOLD`)
- `GET /api/v1/moderation/assets` (MODERATOR/ADMIN) lists the queue; decide with `POST /api/v1/moderation/assets/:id/decision`.

### Analytics / popularity stale
- Rollup runs hourly in asset-worker; run it by hand with `/asset-worker rollup`.

## 4. Secrets & keys

| Secret | Notes |
|---|---|
| `ASSET_KEK` | base64 of 32 bytes, wraps every per-asset DEK. **Losing it = losing every original.** Keep it in Vault with backup; the service refuses to start in production without it. Rotation requires re-wrapping `dek_encrypted` (not automated yet). |
| `INTERNAL_HMAC_SECRET` | must equal the gateway's; mismatch ⇒ every authenticated call 401 |
| `MINIO_SECRET_KEY`, `MEILI_MASTER_KEY` | dev defaults are rejected when `APP_ENV=production` |

## 5. Security scans

Last run 2026-09-28 (Phase 7), toolchain `golang:1.26-alpine` (go1.26.8):

- `gosec`: no HIGH (integer narrowing saturated, zip64 size check in uint64, gateway refuses the dev HMAC secret in production).
- `govulncheck`: **0 vulnerabilities** in asset-service, blockchain-service, api-gateway, user-service after moving the Go modules that needed it to `go 1.25` and upgrading amqp091-go 1.13.0, fiber 2.52.12, gorilla/websocket 1.5.3, pgx 5.9.2, x/net 0.55, x/text 0.39, go-ethereum 1.17.6, x/image 0.45.
- Stdlib fixes arrive with the base image: rebuild images when a new Go 1.26.x patch ships (`docker pull golang:1.26-alpine`).

Re-run:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/asset-service \
  golang:1.26-alpine sh -c 'go install golang.org/x/vuln/cmd/govulncheck@latest && govulncheck ./...'
```
