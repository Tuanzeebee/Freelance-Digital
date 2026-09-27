# asset-service

Module 03 Asset Management — upload, verification pipeline, on-chain registration (non-custodial, EIP-712), listing and marketplace reads.

- **Start here:** [HANDOVER.md](HANDOVER.md) — what was built, where to fix what, invariants, known traps, open items
- Spec: [03_ASSET_MANAGEMENT.md](03_ASSET_MANAGEMENT.md) (v2) · decisions: [ADR-003](../../docs/decisions/003-asset-management-v2.md)
- API contract: [api/openapi.yaml](api/openapi.yaml)
- Port 8082, reached only through the API Gateway (`/api/v1/assets*`, `/me/assets*`, `/categories`, `/downloads/*`).

Two binaries from one image: `/app` (HTTP API + status consumer) and `/asset-worker` (`cmd/asset-worker`: bundle verification, sealing, outbox relay, 10-minute sweep). Compose runs both; **the outbox relay lives in the worker**, so events only flow while `asset-worker` runs.

## Upload pipeline

`POST /assets` (DRAFT + presigned multipart, 16MB parts, URLs valid 1h) → client PUTs parts straight to MinIO (`asset-staging`) → `POST /assets/:id/upload-complete` → PENDING + `asset.process` → worker: size/sha256 check → zip guards + canonical hash + preview → dup check → ClamAV → DETECTING + `asset.uploaded{bundle_url}` (presigned GET, 15 min, in-network host) → ai-service → `detection.completed` → `asset.finalize`: PASSED/HOLD are sealed with AES-256-GCM envelope encryption into `asset-originals`, rejected bundles dropped. Infra failures (MinIO, ClamAV, DB) are retried and never skipped: the asset stays PENDING.

Secrets: `ASSET_KEK` (base64, 32 bytes) wraps each asset's data key — unset in dev falls back to a **public** dev key with a warning; `APP_ENV=production` refuses to start without it (inject from Vault), as it does for the default `MINIO_SECRET_KEY`.

MinIO no longer publishes images to Docker Hub/quay; compose uses the pinned community build `pgsty/minio` / `pgsty/mc`. ClamAV limits are raised to 600M in `infrastructure/docker/clamav/clamd.conf` (default 100MB would reject large bundles as `SCAN_LIMIT`).

## Marketplace (Phase 5)

- `GET /assets` reads Postgres with keyset cursors (`(listed_at,id)` / `(price_vnd,id)`, partial indexes in migration 0004); pages are cached in Redis under a version counter that every list/unlist/edit bumps, so a delisted asset never survives in cache.
- `GET /assets/search` reads Meilisearch (index `assets`, public fields only). Meilisearch down → 503 `SEARCH_UNAVAILABLE`; `/assets` keeps working.
- search-sync runs in `asset-worker` on its own queue `asset-worker.search` (bound to `asset.listed|delisted|price_changed|updated` on `fdasmart.events`) and re-reads the DB for every event, so order/duplicates don't matter. Rebuild: `docker compose exec asset-worker /asset-worker reindex`.
- `PATCH /assets/:id` needs `If-Match: <ETag from GET>` (428 without, 412 when stale); unknown fields (e.g. `content_hash`) → 400. Prices: `price_vnd` integer, `price_avax_wei` decimal **string**.
- Rate limits are enforced in asset-service (Redis, fail-open on Redis errors); the gateway overwrites `X-Forwarded-For` with the real client IP.

## Ownership, downloads, analytics, moderation (Phase 6)

- `GET /assets/:id/ownership` is a DB projection (chain/contract from the stored attestation); the frontend verifies on-chain itself. No RPC in the request path.
- `payment.completed` (`fdasmart.events`) → `entitlements` (UNIQUE `order_id`, so redelivery is a no-op) + sale in `asset_stats_daily`; the rail decides which amount is read.
- `POST /assets/:id/download` (owner or entitled buyer) → token link, 5 min, 3 uses; only a SHA-256 of the token is stored in Redis. `GET /downloads/:token` decrypts the original while streaming and writes `asset_download_audit` (account, reason, client IP).
- `POST /assets/:id/track` counts a viewer once per event per 30 min (Redis) and unique viewers with HyperLogLog; the owner's own views are ignored. `asset-worker` rolls Redis into `asset_stats_daily` hourly (absolute values, re-runnable: `docker compose exec asset-worker /asset-worker rollup`) and recomputes `popularity` for `sort=popular` and the search index.
- Moderators (`MODERATOR`/`ADMIN`): `GET /moderation/assets` (HOLD queue + detection report) and `POST /moderation/assets/:id/decision` (approve → PASSED + attestation request; reject needs a reason). Rejected originals stay encrypted as evidence.
- NEW_VERSION verdicts pass automatically only when the seller declared `parent_asset_id` (their own asset; someone else's → 403).
- RabbitMQ restarts no longer kill the process: consumers reconnect every 3 s, the outbox holds events meanwhile.

## Operations (Phase 7)

- Runbook (outages, DLQ replay, reindex, key handling, accepted scan findings): [RUNBOOK.md](RUNBOOK.md).
- Metrics: asset-service `GET /metrics` (internal port only, never proxied), asset-worker `:9090/metrics` (`WORKER_METRICS_PORT`). Stdlib exporter in `internal/metrics`.
- Kubernetes: `infrastructure/k8s/deployments/{asset-service,asset-worker,asset-infra}.yaml` + `configmaps/asset-config.yaml` + `asset-secrets` (see `secrets/app-secrets.example.yaml`).
- The sweep also retries detection for `FAILED` assets (ai-service errors) every 15 min.

## Auth

Identity comes from gateway-signed `X-User-*` headers, verified with `goauth.InternalAuth` (`INTERNAL_HMAC_SECRET` must match the gateway). Raw headers without a valid signature get 401. `APP_ENV=production` refuses to start with the dev secret.

## Build & test

The service imports `packages/go-auth` through a `go.mod` replace, so images build from the **repo root**:

```bash
docker compose build asset-service
```

On the Windows dev machine Application Control blocks locally built test binaries; run tests in a container:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod \
  -w /src/services/asset-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./...
```

Integration tests (repository, outbox, schema constraints) need a migrated Postgres and are skipped otherwise:

```bash
docker network create t && docker run -d --rm --name tpg --network t \
  -e POSTGRES_USER=freelance -e POSTGRES_PASSWORD=freelance -e POSTGRES_DB=freelance postgres:16-alpine
MSYS_NO_PATHCONV=1 docker run --rm --network t -v "$(pwd -W)/migrations:/m:ro" migrate/migrate:v4.17.1 \
  -path /m -database "postgres://freelance:freelance@tpg:5432/freelance?sslmode=disable" up
# then the go test command above with --network t and
#   -e TEST_DATABASE_URL=postgres://freelance:freelance@tpg:5432/freelance?sslmode=disable
```

## Code generation

Queries live in `internal/repository/queries/*.sql`; sqlc reads the schema straight from `migrations/`. After changing either:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -w /src sqlc/sqlc:1.27.0 generate
```

Money never passes through float: `asset_rows` casts `price_avax_wei` to text and the entity carries it as a decimal string.

## Events

All events go through the transactional outbox (`asset_outbox`), relayed every second with `FOR UPDATE SKIP LOCKED` (safe with several replicas). Pipeline events use `asset.events`, business events `fdasmart.events`. Failing consumer messages are retried once, then parked in `asset-service.dlq`.

## Migrations

golang-migrate, one version table per service: `asset_service_schema_migrations` (`make migrate-up` sets `x-migrations-table` automatically).

**Existing dev databases** were migrated with the old shared `schema_migrations` table, which silently skipped migrations of whichever service ran second. Check what actually exists, then record it once per service:

```bash
# is the assets table there, and which columns?
psql "$DATABASE_URL" -c '\d assets'
# record the version that really exists (e.g. 2 if detection_* columns exist, 1 if not)
migrate -path services/asset-service/migrations \
  -database "$DATABASE_URL&x-migrations-table=asset_service_schema_migrations" force 2
# then do the same for user-service with its real version, and run `make migrate-up`
```

A fresh dev database (`docker compose down -v`) needs none of this.
