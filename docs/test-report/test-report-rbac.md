# RBAC E2E Test Report — PR #5 on `main` (commit `1a3353b`)

**Summary**: Shell + psql end-to-end test against `postgres:16-alpine` + `user-service` binary built from `main`. Migration `0001_init_rbac` applied successfully on a fresh DB. Auth round-trip, 3-layer permission check, and OWN-scope check all pass. `audit_logs` writes both `SUCCESS` and `UNAUTHORIZED` rows from the same code path as expected. No recording — all evidence is text (`/tmp/rbac-evidence.txt`).

## Result by assertion (concrete pass/fail criteria from plan)

### Test 1 — Auth round-trip
- **1.1 register alice** — **passed**. HTTP 201, body includes JWT (3 parts), 64-hex refresh, account fields, default FREELANCER role implied by token payload.
- **1.2 GET /me with bearer** — **passed**. HTTP 200, `roles[0].code = "FREELANCER"`, `permissions` includes `ASSET_CREATE_OWN`.
- **1.3 GET /me with NO bearer** — **passed**. HTTP 401, `error.code = "UNAUTHORIZED"`, message `"missing Authorization bearer token"`.
- **1.4 login correct password** — **passed**. HTTP 200, fresh access token issued.
- **1.5 login wrong password** — **passed**. HTTP 401, `error.code = "INVALID_CREDENTIALS"` (bcrypt verify catches mismatch).
- **1.6 refresh** — **passed**. HTTP 200, new refresh token **differs from** input (rotation).
- **1.7 reuse old refresh** — **passed**. HTTP 401, `error.code = "INVALID_TOKEN"` (old token revoked on rotation).
- **1.8 logout new refresh** — **passed**. HTTP 200, `data.revoked = true`.

### Test 2 — 3-layer permission check (the actual feature)
- **2.1 alice (FREELANCER) → GET /admin/rbac/roles** — **passed**. HTTP 403, body `{"error":{"code":"FORBIDDEN","message":"no role grants this permission"}}`. **Layer 1** rejected as designed.
- **2.2 audit row written for UNAUTHORIZED** — **passed**. `audit_logs` id=1, `action='ADMIN_ACCESS'`, `status='UNAUTHORIZED'`, `error_message='no role grants this permission'`. Async writer drained within 1s.
- **2.3 SQL bootstrap ADMIN + re-login** — **passed**. JWT payload now includes `"roles":["FREELANCER","ADMIN"]` and 10 permissions including `ADMIN_VIEW_ALL`, `ASSET_DELIST_ALL`, `DISPUTE_RESOLVE_ALL`.
- **2.4 admin → GET /admin/rbac/roles** — **passed**. HTTP 200, returns all 7 seeded roles (`GUEST`, `FREELANCER`, `CLIENT`, `BOTH`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`). **Layer 1** passes.
- **2.5 audit row written for SUCCESS** — **passed**. `audit_logs` id=2, `action='ADMIN_ACCESS'`, `status='SUCCESS'`, empty `error_message`. Both outcomes written from the same middleware code path.
- **2.6 on_chain_banned=true mid-session** — **passed**. Reusing the JWT issued *before* the ban: HTTP 403, `error.message = "account banned (on-chain or DB)"`. **Layer 2** enforced at request time, not only at login. Audit row id=3 `status='UNAUTHORIZED'` with `error_message='account banned (on-chain or DB)'`. Bonus observation: a fresh login while banned returns 403 `ACCOUNT_BANNED` (login itself also enforces the flag).

### Test 3 — OWN-scope (direct usecase invocation against live DB)
Driven through a temporary Go harness importing `usecase.RBACUsecase` and calling `CheckPermission` against the live `pgxpool` (cleaned up after run).

- **3.1 caller=alice, permission=ASSET_CREATE_OWN, owner=alice** — **passed**. `Allowed=true`, no error.
- **3.2 caller=alice, permission=ASSET_CREATE_OWN, owner=mallory** — **passed**. Returns `ErrScopeViolation` with `Reason='OWN scope: resource owned by another account'`. **Layer 3** denial path exercised.
- **3.3 caller=alice, permission=ASSET_VIEW_ALL, owner=mallory** — **passed**. `Allowed=true`, `Reason=""`. ALL-scope permission bypasses Layer 3 owner comparison.

## Audit log aggregate
```
    action    |    status    | count
--------------+--------------+-------
 ADMIN_ACCESS | SUCCESS      |     1
 ADMIN_ACCESS | UNAUTHORIZED |     2
```
Both branches of the middleware decision tree wrote rows. Same `action='ADMIN_ACCESS'` value across both states (taken from `RequirePermissionOptions.Action` in main.go).

## Observations / nits (not blockers)
1. **Register handler returns wrong `is_active` in the response body**: the 201 from `POST /auth/register` shows `"is_active": false` and empty `stake_amount`, but the very next `GET /me` for the same account returns `"is_active": true` and `"stake_amount": "0"`. The DB row is correct (the column has `DEFAULT TRUE`). It looks like the register usecase returns the account struct it constructed in-memory *before* the DB-side defaults populated it. Cosmetic; clients should never trust this field from the register response. Worth a follow-up to either re-fetch after `INSERT ... RETURNING` or set the defaults in Go too.
2. **Layer 2 also enforced at login**: `LoginWithPassword` rejects accounts with `on_chain_banned = true`. Defense in depth, but worth noting it's belt-and-suspenders with the middleware check. Not a defect.
3. **Existing admin endpoints all use ALL-scope (`ADMIN_VIEW_ALL`)**, so the OWN-scope path is currently only exercised by the direct usecase call (Test 3). Once a real OWN-scope HTTP route lands (e.g. `DELETE /assets/:ownerID`), an HTTP-level OWN-scope smoke test should be added.

## Setup as executed (reference)
- `docker compose up -d postgres` → healthy
- `migrate -path services/user-service/migrations -database $URL up` → `1/u init_rbac (95ms)`
- `go build -o /tmp/user-service .` (from `services/user-service`) → clean
- `BCRYPT_COST=10 JWT_SECRET=... PORT=8081 /tmp/user-service` → serving `/health` 200
- Postgres state inspected via `docker exec ... psql`

## Evidence file
Full request/response transcript + every `psql` output: `/tmp/rbac-evidence.txt` (138 lines, attached to the GitHub session message).
