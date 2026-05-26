# RBAC — Role-Based Access Control

This document describes the RBAC implementation for the Freelance Digital platform.

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                       Request Flow                                │
└──────────────────────────────────────────────────────────────────┘

   Client                 api-gateway                user-service
     │                         │                          │
     │  Authorization:         │                          │
     │   Bearer <JWT>          │                          │
     ├────────────────────────▶│                          │
     │                         │ middleware.JWT()         │
     │                         │  - verify HS256          │
     │                         │  - extract account_id    │
     │                         │  - set X-User-* headers  │
     │                         ├─────────────────────────▶│
     │                         │                          │ middleware.JWT()
     │                         │                          │  - re-verify locally
     │                         │                          │
     │                         │                          │ middleware.RequirePermission(code)
     │                         │                          │  Layer 1: DB permission edge
     │                         │                          │  Layer 2: on-chain banned
     │                         │                          │  Layer 3: OWN scope vs ALL
     │                         │                          │
     │                         │                          │ handler.SomeAdminEndpoint
     │                         │                          │
     │                         │                          │ AuditWriter.Enqueue(...)
     │                         │                          │  (async, non-blocking)
     │                         │                          │
     │                         │◀─────────────────────────┤
     │◀────────────────────────┤                          │
```

## Tables (services/user-service/migrations/0001_init_rbac.up.sql)

| Table | Purpose |
|------|---------|
| `accounts` | Canonical user (Web2 email/password + Web3 primary_wallet) |
| `account_wallets` | One account → many wallets |
| `modules` | Logical grouping of functions (ASSET, ESCROW, ADMIN, …) |
| `functions` | One API endpoint (HTTP method + path) |
| `permissions` | Function × scope (OWN / ALL) — the grantable unit |
| `roles` | GUEST, FREELANCER, CLIENT, BOTH, MODERATOR, ADMIN, SUPER_ADMIN |
| `role_permissions` | role → permission edges |
| `account_roles` | account → role assignments (with optional `expires_at`) |
| `blockchain_sync_log` | Raw on-chain events captured by blockchain-service |
| `wallet_blockchain_state` | Cached on-chain state (banned, stake, violations) |
| `audit_logs` | Partitioned monthly; every guarded request emits one row |
| `refresh_tokens` | SHA-256-hashed refresh token bodies |
| `login_history` | Append-only login events for anomaly detection |

Seed data (system roles, modules, functions, permissions, default role-permission mapping) ships in the same migration.

## The three-layer permission check

`services/user-service/internal/usecase/rbac_usecase.go::CheckPermission` implements the architecture in `CLAUDE.md`:

1. **DB role edge** — does any active role assigned to the account have a `role_permissions` row for this permission code?
2. **On-chain ban** — is `accounts.on_chain_banned` (synced from `blockchain_sync_log` by blockchain-service) or `accounts.is_banned` (DB-side) set? Either is a hard deny.
3. **Scope** — if the permission's `scope = 'OWN'`, the resource owner UUID must equal the caller's account ID. ALL-scope permissions skip this layer.

If any layer denies, the request returns `403 FORBIDDEN` and an audit row with `status = 'UNAUTHORIZED'` is queued.

## Using the middleware

```go
import (
    "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/middleware"
    "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/usecase"
)

requireAuth  := middleware.JWT(tokens)
requireAdmin := middleware.RequirePermission("ADMIN_VIEW_ALL", middleware.RequirePermissionOptions{
    RBAC:   rbacUC,
    Audit:  auditWriter,
    Action: "ADMIN_ACCESS",
})

// Guard every route in the group with JWT + admin permission.
admin := api.Group("/admin", requireAuth, requireAdmin)
admin.Get("/users", listUsersHandler)
```

For **OWN-scope** endpoints, pass an `Owner` extractor so the middleware can compare against the caller:

```go
ownAsset := middleware.RequirePermission("ASSET_DELIST_OWN", middleware.RequirePermissionOptions{
    RBAC:   rbacUC,
    Audit:  auditWriter,
    Owner:  middleware.ResourceFromParam("ownerID"),
    Action: "ASSET_DELIST",
})
api.Delete("/users/:ownerID/assets/:id", requireAuth, ownAsset, deleteAssetHandler)
```

## Token model

- **Access JWT** — `HS256`, 15 min default TTL. Claims include `account_id`, `username`, `roles`, `permissions`. Permissions in the JWT are an optimisation; the DB-backed `CheckPermission` is authoritative.
- **Refresh token** — random 48 bytes → base64url. Persisted as `sha256(raw)` in `refresh_tokens`. Default TTL 7 days. Rotated on every `/auth/refresh`.

## API surface (user-service)

### Public

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/v1/auth/register` | Email + password signup; assigns `FREELANCER` by default |
| `POST` | `/api/v1/auth/login`    | Email + password login |
| `POST` | `/api/v1/auth/refresh`  | Rotate refresh token, return new pair |
| `POST` | `/api/v1/auth/logout`   | Revoke a single refresh token |

### Authenticated (`requireAuth`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/v1/me` | Current account + roles + permissions |

### Admin (`requireAuth` + `requireAdmin` — needs `ADMIN_VIEW_ALL`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET`    | `/api/v1/admin/rbac/roles` | List every role |
| `GET`    | `/api/v1/admin/rbac/permissions` | List every permission |
| `GET`    | `/api/v1/admin/rbac/accounts/:accountID/roles` | Roles currently assigned to an account |
| `GET`    | `/api/v1/admin/rbac/accounts/:accountID/permissions` | Effective permissions for an account |
| `POST`   | `/api/v1/admin/rbac/accounts/:accountID/roles/:roleCode` | Assign a role |
| `DELETE` | `/api/v1/admin/rbac/accounts/:accountID/roles/:roleCode` | Soft-revoke a role |

All responses use the standard envelope from `CLAUDE.md`:

```json
{
  "success": true,
  "data": { ... },
  "error": null,
  "meta": { "timestamp": "...", "request_id": "..." }
}
```

## Audit logging

Every guarded request emits one row via `usecase.AuditWriter`, which buffers entries and persists them from a single background goroutine — never blocking the request path. When the buffer is saturated the writer drops entries and logs a warning so ops can size it.

Audit rows include caller IP, user agent, the permission code that was checked, and the outcome (`SUCCESS`, `FAILED`, `UNAUTHORIZED`). The `audit_logs` table is partitioned monthly; the 2026 partitions ship in the initial migration.

## Bridging on-chain state

The `accounts.on_chain_banned` and `accounts.violation_count` columns are **caches** of on-chain state. They are populated by a sync worker (in `blockchain-service`, not in this PR) that consumes `blockchain_sync_log` rows and upserts into `wallet_blockchain_state` and `accounts`. The middleware never queries the chain directly — it relies on these cached values, which keeps the auth path P99 ≪ 50 ms.

## Local setup

```bash
make up                # boots postgres + every service
make migrate-up        # applies services/user-service/migrations/0001_init_rbac.up.sql
make test              # runs unit tests (usecase coverage ≥ 80%)
```

To exercise an admin flow:

```bash
# 1. Register two accounts.
curl -sX POST localhost:8081/api/v1/auth/register \
     -H 'content-type: application/json' \
     -d '{"username":"alice","email":"alice@example.com","password":"supersecret"}'

# 2. Promote alice to ADMIN directly in the DB (bootstrap; subsequent
#    promotions go through the admin API):
docker compose exec postgres psql -U freelance -d freelance -c \
  "INSERT INTO account_roles(account_id, role_id)
   SELECT id, (SELECT id FROM roles WHERE code='ADMIN')
   FROM accounts WHERE username='alice';"

# 3. Login as alice, then call the admin API with her access token.
curl -sX POST localhost:8081/api/v1/auth/login \
     -H 'content-type: application/json' \
     -d '{"email":"alice@example.com","password":"supersecret"}'
```
