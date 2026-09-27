# Module 03 — E2E suite

Black-box scripts (Python stdlib only) against a real, **isolated** compose stack
(project `p3e2e`, shifted host ports, so it never collides with your own
`freelance-digital` dev stack on the default ports).

| Script | Covers | Last result |
|---|---|---|
| `e2e_p3.py` | upload pipeline: presigned multipart, hash/zip guards, ClamAV (EICAR), dup 409, preview, ciphertext originals | 34/34 |
| `e2e_p4.py` | non-custodial registration on Anvil: attestation, stolen/replayed attestation, revert, tx of another asset, relayer | 16/16 |
| `e2e_p5.py` | marketplace: PATCH+ETag, list/unlist, keyset paging over 10k seeded assets, Meilisearch, p95 < 150 ms | 31/31 |
| `e2e_p6.py` | ownership projection, entitlement + download tokens, tracking/analytics, moderation, new version, outbox across a RabbitMQ restart | 28/28 |
| `e2e_p7.py` | metrics, FAILED → DETECTING retry, all consumers survive a RabbitMQ restart, gateway refuses the dev HMAC secret in production | 15/15 |
| `e2e_persona.py` | user-service `PUT /me/role` through the gateway (register → OTP → login → persona → refresh) | 10/10 |

Scripts chain on each other (`e2e_p7` → `e2e_p4` → `e2e_p3` helpers): always run **from this directory**.
They use public, value-less test credentials only (Anvil dev accounts, `dev-internal-secret`).

## Run

```bash
cd <repo root>
E2E=services/asset-service/test/e2e
export COMPOSE_PROFILES=worker,chain
F="-p p3e2e -f docker-compose.yml -f $E2E/compose.e2e.yml"

# 1. infra (build services ONE AT A TIME on small machines — parallel builds hung Docker Desktop)
docker compose $F up -d postgres rabbitmq redis mailhog minio minio-init meilisearch clamav
for s in asset-service blockchain-service user-service api-gateway; do docker compose $F build $s; done
docker tag p3e2e-asset-service:latest p3e2e-asset-worker:latest   # same image

# 2. migrations (per-service version table, same as `make migrate-up`)
for dir in services/*/migrations; do svc=$(basename $(dirname $dir)); \
  MSYS_NO_PATHCONV=1 docker run --rm --network p3e2e_default -v "$(pwd -W)/$dir:/migrations" migrate/migrate \
  -path=/migrations -database "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable&x-migrations-table=$(echo $svc | tr - _)_schema_migrations" up; done

# 3. local chain + AssetRegistry (deployer = Anvil #0 = admin + REGISTRAR_ROLE -> 0x5FbDB2315678afecb367f032d93F642f64180aa3)
docker run -d --name anvil --network p3e2e_default -p 8545:8545 --entrypoint anvil ghcr.io/foundry-rs/foundry:latest --host 0.0.0.0 --chain-id 43113
BIN=0x$(tr -d '\r\n ' < services/blockchain-service/internal/contract/testdata/AssetRegistry.bin)
MSYS_NO_PATHCONV=1 docker run --rm --network p3e2e_default --entrypoint cast ghcr.io/foundry-rs/foundry:latest send \
  --rpc-url http://anvil:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --create "$BIN" "constructor(address)" 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

# 4. services
docker compose $F up -d --no-build user-service asset-service asset-worker blockchain-service api-gateway

# 5. tests
cd $E2E
python e2e_p3.py && python e2e_p4.py && python e2e_p6.py && python e2e_p7.py && python e2e_persona.py
# p5 needs a clean asset table + 10k seed + reindex first:
docker exec p3e2e-postgres-1 psql -U freelance -c "TRUNCATE assets CASCADE"
docker exec -i p3e2e-postgres-1 psql -U freelance -q < seed.sql
docker exec p3e2e-asset-worker-1 /asset-worker reindex
python e2e_p5.py

# 6. stop (volumes kept)
docker compose $F stop && docker stop anvil
```

Ports: gateway 28080, asset-service 28082, worker metrics 29090, MinIO 29000, RabbitMQ 25672 / UI 25673, Postgres 55432.
If a test fails on "already exists"/duplicate data from an earlier run, `TRUNCATE assets CASCADE` (test DB only) and rerun.
