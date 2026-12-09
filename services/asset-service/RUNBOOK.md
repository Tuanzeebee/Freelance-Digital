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
| asset-worker queues `asset-worker.evidence`, `asset-worker.preview` (PE-1, ADR-064) | receipts (re-hash, rescan, sign, anchor request); preview scan, render, moderation, receipt | only receipts and previews wait; uploads, downloads and listings are unaffected |
| pdf-renderer (:8090, internal network `render` only) | turns one PDF into page JPEGs for a preview (`PREVIEW_PDF_ENABLED`) | PDF previews wait 2 s + 8 s in the job, then requeue, then end `FAILED: RENDERER_OFF`; image and workflow previews unaffected |
| office-renderer (:8095, internal network `office` only, PE-2) | converts one Office file to a PDF of at most 25 pages with LibreOffice (`PREVIEW_OFFICE_ENABLED`, needs `PREVIEW_PDF_ENABLED`) | Office previews wait 2 s + 8 s, requeue, then `FAILED: RENDERER_OFF`; PDF, image and workflow previews unaffected |
| preview-gateway (:8096 files, :9096 health/metrics, internal network `preview` only, PE-2) | serves the files of published site previews at `<label>.PREVIEW_SITE_DOMAIN` (`PREVIEW_SITE_ENABLED`) | live previews show the browser's error inside the frame; nothing else is affected |

**Invariants never to break during an incident:** an asset reaches `REGISTERED` only via
a verified receipt (`registry.confirmed`); originals are only readable through
`/downloads/:token`; no one sends `register()` for a seller; nothing skips ClamAV.
PE-1/PE-2: pdf-renderer and office-renderer never get a secret, an extra network or a writable root
(`scripts/test-pdf-renderer-isolation.sh` and `scripts/test-office-renderer-isolation.sh` must stay
ISOLATED), and they never share a network; preview-gateway reaches only MinIO with a read-only user
(`scripts/test-preview-gateway-isolation.sh` ISOLATED) and never holds another service's key; a preview is public only after the
seller published it by hash; a failed integrity re-check never changes an asset's status.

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
| `rabbitmq_detailed_queue_messages_ready{queue=...}` | backlog per queue (RabbitMQ plugin) |
| `asset_preview_failures_total{strategy,code}` | previews that ended `FAILED` (worker fault, every page rejected by moderation, sweep gave up after 3 attempts, selection expired); `strategy` ∈ images/workflow/pdf, `code` = the preview error code, anything unknown `other`. Superseded and owner-deleted previews are not counted |
| `asset_evidence_integrity_failed_total` | sealed originals that no longer decrypt or re-hash on the evidence re-check (SECURITY log line too) |

Dashboard: `monitoring/grafana/dashboards/asset-preview.json` (failures by code, preview/evidence
messages and job time, backlog, DLQ). Renderer numbers stay in the logs (D18-7), and no log
shipper feeds Loki yet:

```bash
docker compose logs asset-worker | grep "pdf rendered"   # pages, cpu_ms, peak_rss_kb, wall_ms, build
docker compose logs pdf-renderer | grep "ready in"       # one line per start (cold start 16-24 s)
docker inspect --format '{{.RestartCount}}' $(docker compose ps -q pdf-renderer)
```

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
rabbitmq_detailed_queue_messages_ready{queue=~"asset-worker.jobs|asset-service.status|blockchain-service.registrar"} > 100
# PDF renderer unreachable or restarting: PDF previews give up
increase(asset_preview_failures_total{code="RENDERER_OFF"}[15m]) > 0
# Preview or evidence work piling up
rabbitmq_detailed_queue_messages_ready{queue=~"asset-worker.preview|asset-worker.evidence"} > 50
# A sealed original changed or no longer decrypts (investigate at once)
increase(asset_evidence_integrity_failed_total[1h]) > 0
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

### PDF previews end `RENDERER_OFF` / pdf-renderer restarting
- `docker compose ps pdf-renderer` and its `ready in` log line. After a start it answers 503 until
  its compilation cache is rebuilt (16 s on x86-64, 24 s on the A1); jobs wait 2 s + 8 s, then requeue.
- Restarting in a loop: `docker compose logs pdf-renderer`; memory is capped at 768 MiB and one
  document at a time, so an OOM kill means a hostile PDF reached it. The child is killed at 20 s.
- Sellers retry from the preview manager once it is healthy. To stop PDF previews at once:
  `PREVIEW_PDF_ENABLED=false` on asset-service and asset-worker and recreate both (published PDF
  previews disappear, old keys 403; images and workflow untouched).

### Office previews end `RENDERER_OFF` / office-renderer restarting (PE-2)
- `docker compose ps office-renderer` and its `ready in … (LibreOffice x.y)` log line (under 1 s).
  One document at a time; each runs in its own process group with a fresh profile and is killed at 60 s.
- Restarting in a loop or many `OFFICE_LIMIT`: memory is capped at 1 GiB (a 1,000-slide deck peaks
  near 840 MiB); the kernel killing LibreOffice ends that document as `OFFICE_LIMIT`, the server stays.
  `docker compose logs office-renderer` shows type, size, code and wall time per document, never content.
- To stop Office previews at once: `PREVIEW_OFFICE_ENABLED=false` on asset-service and asset-worker,
  recreate both (published Office previews disappear, old keys 403; PDF, images, workflow untouched).
- Monthly: rebuild the image (Debian LibreOffice security updates) and run
  `docker build -f infrastructure/docker/office-renderer/Dockerfile --target test` (README in
  `cmd/office-renderer/soffice_test.go`); it fails if a script engine (Basic, Python, Java) appears.

### Live previews (site) do not open / a site must go now (PE-2)
- `docker compose logs preview-gateway` holds only store errors (preview id, never a label or a path);
  refusals are counted by reason on `:9096/metrics` (`preview_gateway_refused_total`, from a container on `preview`).
- One site: unpublish it (seller) or disable it (admin asset panel): the marker goes, every open
  session stops at its next request. All sites: `PREVIEW_SITE_ENABLED=false` on asset-service,
  asset-worker and preview-gateway, recreate the three.
- Many `SITE_LIMIT`/`SITE_EMPTY`: build outputs above 2,000 files or 50 MiB, or a folder without
  allowlisted files. `SITE_INFECTED` is logged SECURITY with the signature; the seller sees the code only.
- Quota: 30 sessions a day per buyer (`preview_views.outcome = 'refused_quota'`).
- Every session shows a Cloudflare 526: the Origin CA certificate in `PREVIEW_TLS_DIR` expired or does not
  name `*.provaspace.me`; 52x for every host: Caddy has no `*.PREVIEW_SITE_DOMAIN` block (no `site.caddy` in
  `PREVIEW_TLS_DIR`, or `PREVIEW_TLS_DIR` unset). `docker compose logs caddy | grep preview` shows which.
  Steps: `docs/runbooks/deploy.md`, "PE-2 site previews".

### Many `OFFICE_CORRUPT` / `OFFICE_ENCRYPTED` / `OFFICE_LIMIT`
- Expected for password-protected files, files whose bytes are not the format their extension
  says (the import filter is forced per type), and very heavy sheets or decks (60 s, 1 GiB, a PDF
  of at most 10 MiB). Macros never run: the image has no script engine.

### Many `PDF_LIMIT` / `PDF_CORRUPT`
- Expected for scanned books, huge pages or broken files (limits: 10 MiB file, 5 pages, 20 s,
  192 MiB WASM memory). A sudden rise from one seller is worth a look in the moderation tools.

### Preview stuck in `SCANNING` / `QUEUED` / `RENDERING`
- The sweep (every `PREVIEW_SWEEP_INTERVAL`, 5 min) requeues anything older than
  `PREVIEW_STUCK_AFTER` (15 min) and gives up at the third attempt with `INTERNAL` (counted).
  Selections left more than 24 h end `SELECTION_EXPIRED`. Nothing to do by hand.

### Taking one preview down
- `POST /api/v1/moderation/assets/:id/previews/:pid/disable` with a reason (admin asset panel);
  every viewing key is revoked at once, who/when/why is recorded.
- All previews: `PREVIEW_ENABLED=false` on asset-service and asset-worker.

### Evidence receipts not anchored
- Open batches: `SELECT id, status, requested_at FROM evidence_anchor_batches WHERE status <> 'ANCHORED' ORDER BY requested_at;`
- asset-worker re-requests a batch after `EVIDENCE_ANCHOR_RETRY` (30 min); blockchain-service needs
  RPC and gas on its anchor key. Receipts stay signed and verifiable meanwhile (`anchor_status` pending or failed).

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
