# Module 03 — E2E suite

Black-box scripts (Python stdlib only) against a real, **isolated** compose stack
(project `p3e2e`, shifted host ports, so it never collides with your own
`freelance-digital` dev stack on the default ports).

| Script | Covers | Last result |
|---|---|---|
| `e2e_p3.py` | upload pipeline: presigned multipart, hash/zip guards, ClamAV (EICAR → `MALWARE:`, zip with the encryption bit set → `HEURISTIC: Heuristics.Encrypted.Zip`), dup 409, preview, ciphertext originals | 35/35 |
| `e2e_p4.py` | non-custodial registration on Anvil: attestation, stolen/replayed attestation, revert, tx of another asset, relayer | 16/16 |
| `e2e_p5.py` | marketplace: PATCH+ETag, list/unlist, keyset paging over 10k seeded assets, Meilisearch, p95 < 150 ms | 31/31 |
| `e2e_p6.py` | ownership projection, entitlement + download tokens, tracking/analytics, moderation, new version, outbox across a RabbitMQ restart | 28/28 |
| `e2e_p7.py` | metrics, FAILED → DETECTING retry, all consumers survive a RabbitMQ restart, gateway refuses the dev HMAC secret in production | 15/15 |
| `e2e_escrow.py` | Module 05 dual-rail checkout: offer projection, QR order + signed sandbox webhook (mismatch, redelivery, unmatched), wallet order with a real Anvil tx verified by blockchain-service (confirmations, wrong reference, reused hash), entitlement → download, confirm → user-service review gate, dispute → admin favor_buyer refund, worker auto-complete, expiry, ledger balance; Phase 5: payout accounts with 2FA step-up (signed `X-User-AMR`), sealed account number + audited admin instructions, payout mark-executed once, AVAX refund sent from the treasury (Anvil #9) → order REFUNDED → `escrow.refunded` → asset-service revokes the download, clawback holdback-then-reserve + cap, worker holdback release; Phase 6: public `/orders/:id/proof` (hashes only), worker batch → Merkle root anchored on Anvil (anchor key = Anvil #8), `escrow-service/scripts/verify_proof.py` VERIFIED, event edited in the DB → verification FAILS, RPC down (anvil disconnected) → orders still paid + batch FAILED → reconnect → retried and ANCHORED; Phase 7: timeline (events + anchor tx + money), escrow-summary, `/me/orders?status=`, `research_dataset` variables and no identifiers (spec test 26), escrow-service `/metrics` + escrow-worker DB gauges on 29091 | 80/80 |
| `e2e_dispute.py` | Module 06 Phase 2 (ADR-006): paid QR order → dispute through escrow → `escrow.disputed` → case opened in dispute-service; evidence via presigned MinIO PUT, real ClamAV (clean + EICAR), sealed at rest, audited download by the other party; seller refund → `dispute.resolved` → escrow REFUND_PENDING as `dispute_service`; withdraw → CLAIM_WINDOW; fix offer accepted → COMPLETED; Phase 3: unknown asset → re-check finds nothing → staff queue → claim lock → moderator ruling, escrow stays DISPUTED through the appeal window → CLOSED → refund; above 2.000.000 VND admin + second admin (four-eyes), both parties accept → COMPLETED; staff 60s evidence link (audited, edited token 404); outbox drained, no DLQ; Phase 4: real sealed original → asset-worker integrity re-check → intact: IN_REVIEW at once, AI 0.99 stored but never moves the case, moderator overrule → `ai_agreed=f`; original overwritten in MinIO → R1 rule decides for the buyer → window → refund; admin-only `/staff/metrics`; Phase 5: violation reports on a real listed asset — guest report waits for the Mailhog link (API on 28025) then merges, third independent reporter freezes (asset PAUSED, escrow offer unlisted, seller relist 409), bad-faith reject strikes the guest and relists, KYC'd rights holder + AI similarity freezes, freeze lifts itself after `FREEZE_MAX=45s` and escalates, 3 reports/IP/day, gateway guest route; Phase 6: confirmed malware report → admin proposes enforcement, proposer self-approve 403, second admin approves → asset removed (soft delete, hash kept, 404, escrow offer unlisted), order in its window → R7 system dispute → window → refund, completed order's held holdback only pinned and the seller still active during the appeal window, seller struck, `escrow.seller_risk` tier → next order holds 30%, redelivered `violation.enforced` changes nothing, violation case closes without `dispute.resolved` → `violation.closed` claws the holdback back and user-service suspends the seller; Phase 7: a dispute-worker restart runs one anchoring round, blockchain-service writes the Merkle root on Anvil, the public `GET /cases/:no/proof` (no account ids) passes `dispute-service/scripts/verify_proof.py` against Anvil, party timeline (stranger 404, gateway 401), a case_event edited in the DB makes the script fail; Phase 8: the losing seller appeals (no evidence 400, twice 409), the old window passes with escrow still DISPUTED, the first decider cannot review it, a fresh admin overturns → escrow COMPLETED; an enforced violation appealed and overturned → strike revoked, asset back paused and relistable, tier 0, the R7 order back in its claim window with no refund. Stack sets `ANALYSIS_TIMEOUT=60s`, `APPEAL_WINDOW=20s`, `FREEZE_MAX=45s`, `SELLER_SUSPEND_STRIKES=3`, dispute-worker `ANCHOR_INTERVAL=1h`; needs asset-service + asset-worker + api-gateway + mailhog + user-service + anvil (step 3) + blockchain-service too | 137/137 |
| `e2e_job.py` | Job posting + attachment safety (ADR-008) through the gateway with real accounts (register -> Mailhog OTP -> login -> persona; moderator = `account_roles` insert + re-login): draft, presigned PUT + complete (clean PNG; EICAR in a zip -> rejected/`infected` by real ClamAV; zip with `setup.exe` -> `archive`; `.rar` -> 400), a declared-but-never-uploaded file -> publish 409 `ATTACHMENTS_PENDING` + `pending_ids` -> removed, Figma host check (`figma.com.evil.io` -> 400) and normalisation, publish twice, guest sees only the clean file but a download needs a sign-in (401, ruling 40) and a signed-in freelancer gets the original bytes (`nosniff` + `attachment`), rejected files never served, freelancer `POST /jobs` 403, `t.me/x` job flagged -> moderator queue (flags hidden from guests) -> moderator closes it, two EICAR uploads -> `POSTING_BLOCKED`, MinIO `job-attachments` holds ciphertext only; proposals: apply 201, twice 409 `ALREADY_APPLIED`, `applicants_count` 1, owner-only list, withdraw + re-apply, BOTH owner -> 403 `OWN_JOB`, closed/draft job 409, close leaves proposals alone. Needs postgres rabbitmq redis mailhog minio minio-init clamav + user-service, job-service, api-gateway; clears user-service's `auth:rl:*` limiter keys first (register is 5/h/IP, a run registers 5 accounts); Luong A P0 (confidential jobs): `client_id` hidden from guests and freelancers; an `nda` job shows guests and unsigned freelancers only its summary (`GET /jobs/:id` and the list, even for a signed freelancer); NDA text + hash need a sign-in (401), apply and download before signing 403 `NDA_REQUIRED`, wrong hash 409 `NDA_CHANGED`, malformed hash 400 `fields.nda_hash`, the CLIENT-only owner signing 403 `FORBIDDEN`, signing twice returns the same `accepted_at`; a signed freelancer reads everything, downloads the original bytes and applies; the owner edits the title but not the NDA terms (400 `fields.nda_penalty_vnd`); owner-only access log (one `view_details` per hour, one `download`, no `ip`, owner never logged, moderator logged); `DELETE` on `job.access_log` is refused by the append-only trigger and the signature row keeps `ip` + `user_agent`; ADR-014 (NDA templates + versions): publishing an nda job needs the previewed `nda_confirmed_hash` (400 without), `GET /jobs/nda-templates` (4), a software-v1 job with the DEMO label, a new version = preview + `confirm` (400 without), the signer of v1 drops to the summary + 403 `NDA_REQUIRED` until re-signing and can still read `?version=1`, old content -> 409 `NDA_VERSION_EXISTS`; a PDF NDA (`purpose: nda`) is hashed by its sha256, downloadable unsigned (`application/pdf`, `attachment`, `nosniff`), logged as `download_nda`, never served by the brief route or listed, the brief stays 403; a PDF with `/JavaScript` -> `active_content` -> publish 422 `NDA_FILE_REJECTED`; a pending NDA file -> publish 409 `NDA_FILE_SCANNING`; Dot 0 notifications (18a-18k): a proposal reaches the client's bell (`job.proposal_submitted`, `unread_count`), the gateway websocket `GET /api/v1/ws` with subprotocols `prova.v1, bearer.<token>` answers 101 selecting `prova.v1` and pushes the withdrawal, 401 without or with a junk token, notification-service direct on 28085: `/ws` unsigned 401 and `/ws/<id>` 404, the owner closing is not told about it while the applicant gets `job.closed`, a moderator close tells the client `job.removed_by_moderation` (reason without the `moderation: ` prefix) and the applicant `job.closed`, an nda job leaks only `job_id`/`job_title`/`proposal_id`, mark-read / another account 404 / read-all -> 0, an outbox row un-published and re-sent by the relay still notifies once, **`docker stop p3e2e-rabbitmq-1`** mid-test: the proposal is 201, its outbox row waits, and the notification arrives once the broker is healthy again (the consumer reconnects), the append-only trigger refuses UPDATE of `kind` and DELETE. Needs notification-service up before the job events (its consumer declares the queue the job-service relay publishes to) | 74/74 |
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
for s in asset-service blockchain-service user-service api-gateway escrow-service dispute-service job-service notification-service; do docker compose $F build $s; done
docker tag p3e2e-asset-service:latest p3e2e-asset-worker:latest   # same image
docker tag p3e2e-escrow-service:latest p3e2e-escrow-worker:latest # same image
docker tag p3e2e-dispute-service:latest p3e2e-dispute-worker:latest # same image

# 2. migrations (per-service version table, same as `make migrate-up`)
for dir in services/*/migrations; do svc=$(basename $(dirname $dir)); \
  MSYS_NO_PATHCONV=1 docker run --rm --network p3e2e_default -v "$(pwd -W)/$dir:/migrations" migrate/migrate \
  -path=/migrations -database "postgres://freelance:freelance@postgres:5432/freelance?sslmode=disable&x-migrations-table=$(echo $svc | tr - _)_schema_migrations" up; done

# 3. local chain + AssetRegistry (deployer = Anvil #0 = admin + REGISTRAR_ROLE -> 0x5FbDB2315678afecb367f032d93F642f64180aa3)
docker run -d --name anvil --network p3e2e_default -p 8545:8545 --entrypoint anvil ghcr.io/foundry-rs/foundry:latest --host 0.0.0.0 --chain-id 43113
BIN=$(tr -d '\r\n ' < services/blockchain-service/internal/contract/testdata/AssetRegistry.bin)   # file already starts with 0x
MSYS_NO_PATHCONV=1 docker run --rm --network p3e2e_default --entrypoint cast ghcr.io/foundry-rs/foundry:latest send \
  --rpc-url http://anvil:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --create "$BIN" "constructor(address)" 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

# 4. services
docker compose $F up -d --no-build user-service asset-service asset-worker blockchain-service api-gateway escrow-service escrow-worker dispute-service dispute-worker job-service notification-service

# 5. tests
cd $E2E
python e2e_p3.py && python e2e_p4.py && python e2e_p6.py && python e2e_p7.py && python e2e_persona.py && python e2e_escrow.py
python e2e_job.py       # needs postgres rabbitmq redis mailhog minio clamav + user-service, job-service, notification-service, api-gateway (no asset/escrow/dispute); it stops and restarts p3e2e-rabbitmq-1 (check 18j)
python e2e_dispute.py   # needs postgres rabbitmq redis minio clamav + asset-service/asset-worker + escrow/dispute services
# p5 needs a clean asset table + 10k seed + reindex first:
docker exec p3e2e-postgres-1 psql -U freelance -c "TRUNCATE assets CASCADE"
docker exec -i p3e2e-postgres-1 psql -U freelance -q < seed.sql
docker exec p3e2e-asset-worker-1 /asset-worker reindex
python e2e_p5.py

# 6. stop (volumes kept)
docker compose $F stop && docker stop anvil
```

Ports: gateway 28080, asset-service 28082, escrow-service 28086, dispute-service 28087, job-service 28088, notification-service 28085, Mailhog API 28025, worker metrics 29090 (asset) / 29091 (escrow), MinIO 29000, RabbitMQ 25672 / UI 25673, Postgres 55432.
If a test fails on "already exists"/duplicate data from an earlier run, `TRUNCATE assets CASCADE` (test DB only) and rerun.
After a truncate also clear Redis (`docker exec p3e2e-redis-1 redis-cli FLUSHALL`): stale traffic counters of deleted assets make the
asset-worker rollup fail its whole batch on the `asset_stats_daily` FK (p6 analytics checks then fail).
`e2e_escrow.py` Phase 6: `ANCHOR_INTERVAL` is 1h in this stack (each anchor tx mines an Anvil block and would add confirmations to
the payment checks), so the script triggers anchoring rounds by restarting `p3e2e-escrow-worker-1`. The verifier runs in
`python:3.11-alpine` on `p3e2e_default`: the RPC-down step disconnects/reconnects `anvil`, after which Docker Desktop stops
forwarding host port 8545 (`docker rm -f anvil`, start it again and redeploy the registry if you need `localhost:8545`).
Resetting Anvil while keeping the DB replays deterministic tx hashes; the script uses random tx data where that matters.
Re-run 2026-10-15 on branch `feature/job-posting` (HEAD `fbe61ad`, images rebuilt from the worktree): `e2e_p3.py` 35/35, `e2e_dispute.py` 137/137, `e2e_job.py` 34/34. A reused `p3e2e` volume made `e2e_p3.py` fail twice with `DUPLICATE_EXACT` until `TRUNCATE assets CASCADE` + `redis-cli FLUSHALL`.
Re-run 2026-10-15 after the final fix wave (HEAD `e00e3b3`; api-gateway, job-service, asset-service, dispute-service and ai-service images rebuilt one at a time from the worktree, fresh `p3e2e` volumes): `e2e_job.py` 34/34, `e2e_dispute.py` 137/137; plus an authenticated `POST /api/v1/matching/match` through the gateway (raw ai-service JSON, see `services/job-service/HANDOVER.md` 5b).
Matching p95 (not an E2E script): add `COMPOSE_PROFILES=worker,chain,ai` and `docker compose $F up -d --no-build ai-service` (build it first, one image at a time; the gateway already points at `http://ai-service:8084`), run `services/user-service/scripts/backfill_match_cards.sql` through `docker exec -i p3e2e-postgres-1 psql -U freelance -d freelance`, then POST `/api/v1/matching/match` through the gateway (28080). Numbers: `services/job-service/HANDOVER.md` section 5a.
