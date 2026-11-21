# Prova MCP Server: Design

Date: 21/11/2026 · Branch: `feature/mcp-server` (from `origin/main` 15797425) · ADR to write: ADR-060
Status: **Draft for owner review.** No code, migration or runtime change until the owner approves this spec and the implementation plan.

## 1. Goal

Let a Prova user connect their account to Claude Code, Claude (web/desktop), ChatGPT and other MCP clients, then in natural language:

1. search freelancers and jobs,
2. check their AI Credit balance and history,
3. run Prova's own AI (paid in Credits, after a cost confirmation the server can verify) to turn a request or a document into a job or an asset,
4. create a **draft** job or asset from that AI result.

Principle (owner, 21/11/2026): **MCP searches, runs Prova AI and creates drafts. Prova Web stays the place where content is reviewed, edited and published.**

Out of scope: publishing, editing a draft, buying, paying, wallets, chat, contracts, disputes, admin, mobile.

## 2. Decisions taken in brainstorming (owner, 21/11/2026)

| # | Decision |
|---|---|
| Q1 | Every "AI analyses or fills a form" action through MCP runs on **Prova's AI** (ADR-048 pipeline) and spends Credits like the web. The host model (Claude/ChatGPT) only relays. |
| Q2 | Drafts are created **only from a `generation_id`** of a Prova AI run that **succeeded** and was settled by billing. No free-form content from the host model reaches a draft. One generation → at most one draft, enforced by a DB `UNIQUE`; a repeat returns `409` with the existing draft id. The draft stores `source_generation_id`. |
| Q3 | **No MCP tool edits or publishes** a draft. The create-draft tool returns `{draft_id, status, url}`; the user opens the URL on Prova Web to review, edit and publish. |
| Q4 | Prova is its own **OAuth 2.1 authorization server inside user-service** (no external IdP, no new container on Oracle A1). Authorization code + PKCE, DCR, reuse of the existing Prova login (Privy / email OTP, MFA when enabled), access token `aud=prova-mcp` 15 min, refresh rotation ≤ 7 days with reuse detection, per-scope consent, a connected-apps page. MCP tokens must never reach the web API. |
| Q5 | **Cost confirmation is verified by the server.** `quote_ai_generation` stores a 10-minute quote; `run_ai_generation(quote_id)` runs only when the server knows a human confirmed it: by MCP elicitation when the client supports it, otherwise on `provaspace.app/ai/confirm/<quote>`. A confirmation sent by the model is never accepted. A host's "allow this tool?" dialog is **not** a cost confirmation. |
| Q6 | Architecture A: a new thin Go service `services/mcp-server` (stateless, no DB, no business logic); every business call goes through the Gateway. Billing owns quotes, confirmations, Credits, generations and **signed generation receipts**; job/asset services verify receipts with a public key and never call billing. |
| Q8 | Confirmed before execution: strict refresh reuse detection (no grace window); 7-day fixed family lifetime (no sliding); `asset_draft_fill` = 50 Credits; file-less asset draft + `upload-session` in Module 03. |
| Q7 | Dependencies approved: `github.com/modelcontextprotocol/go-sdk` (mcp-server) and **`github.com/zitadel/oidc/v3`** (user-service). `ory/fosite` was approved first and then dropped (§4.2). |

## 3. What already exists (reuse, do not rebuild)

| Already present | Where | Used for |
|---|---|---|
| RS256 access tokens with `kid` rotation and a JWKS endpoint | `services/user-service/internal/token/token.go` | Signing MCP access tokens (same keys, other audience) |
| Offline JWKS verifier that enforces `iss` and `aud`, Fiber middleware that forwards HMAC-signed `X-User-*` headers | `packages/go-auth` (`goauth.NewVerifier`, `goauth.Middleware`, `HeaderSigner`) | Gateway MCP middleware; mcp-server 401 check |
| Login (Privy, email OTP, Google), MFA and step-up (`amr`) | `services/user-service/internal/usecase/{privy_auth,email_auth,mfa}.go` | The consent page reuses the web session; no new login |
| Route table with per-account limits; web tokens (`aud=fdasmart-api`) on `RequireAuth`/`OptionalAuth` | `services/api-gateway/internal/proxy/proxy.go` | A token with `aud=prova-mcp` already fails every existing route (401) |
| Credit pipeline: quote → `Generate` (idempotency key, `balance >= cost` hold, outbox `ai.generate.requested`) → ai-service → `Complete` (commit/release once) → 3-min sweep, output kept 24 h | `services/billing-service/internal/usecase/credit_usecase.go`, ADR-048 §6, ADR-059 D7 | `run_ai_generation` calls `Generate` unchanged |
| JSON AI actions with strict schema and evidence rules: `job_import` (50), `job_suggest_skills` / `job_suggest_deliverables` (15) | `services/ai-service/app/assist/`, ADR-059 | Job flows; `asset_draft_fill` follows the same pattern |
| Free text extraction of .docx/.xlsx/.txt/.csv, type sniffed from bytes, nothing stored | `POST /api/v1/ai/job-import/extract`, ADR-059 D5 | `extract_document_text` tool |
| Freelancer matching (BM25 en / SBERT vi) | `POST /api/v1/matching/match`, ADR-042 | `search_freelancers` |
| Public job list and detail | `GET /api/v1/jobs`, `GET /api/v1/jobs/:id` | `search_jobs`, `get_job` |
| Job draft creation and its validation | `JobUsecase.CreateDraft` (job-service) | Draft from a receipt |
| Asset draft creation (needs file metadata today) | `UploadUsecase.CreateDraft` (asset-service, Module 03) | Changed in Phase C (§9.3) |

## 4. Dependency check (21/11/2026)

### 4.1 `github.com/modelcontextprotocol/go-sdk` → pin **v1.8.0**

- Latest stable v1.8.0 (14/09/2026); v1.9.0-pre.1 (17/11) is a pre-release and adds no protocol revision, so we don't use it.
- Protocol: v1.7.0+ negotiates 2026-07-28 down to 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05, which covers current Claude and ChatGPT clients.
- License: Apache-2.0 for new code, older contributions still MIT (both fine).
- Advisories: GHSA-wvj2-96wp-fq3f (<1.3.1), GHSA-xw59-hvm2-8pj6 (<1.4.0, DNS-rebinding protection off on localhost), GHSA-89xv-2j6f-qhc8 and GHSA-q382-vc8q-7jhj (≤1.4.0). All are fixed in v1.8.0.
- Direct requirements: `golang-jwt/jwt/v5` (already used by `go-auth`), `google/jsonschema-go`, `segmentio/encoding`, `yosida95/uritemplate/v3`, `golang.org/x/{oauth2,time,tools}`. Its `go 1.25.0` directive fits the 1.26 toolchain.

### 4.2 OAuth library: `github.com/zitadel/oidc/v3` → pin **v3.52.0**, `ory/fosite` rejected

- fosite v0.49.0 (12/12/2024, no release since) depends on `go-jose/v3 v3.0.3`. That version misses the fixes of GHSA-c6gw-w398-hv78 (fixed in 3.0.4) and GHSA-78h2-9frx-2jm8 (high, fixed in 3.0.5). Every v3 ≤ 3.0.5 is also hit by GHSA-mgcc-cww5-fp2q (high, RSA JWK DoS), GHSA-vvm8-gf78-28g4 and GHSA-4w3g-jfj2-cw2q, which have **no v3 fix**. fosite issue #797 (move to go-jose v4) is still open.
- zitadel/oidc v3.52.0 (10/11/2026): Apache-2.0, active (pushed 13/11/2026), depends on `go-jose/v4 v4.1.9` (latest), no open advisory for `zitadel/oidc/v3` in the GitHub Advisory Database.
- Its `go 1.26.0` directive means user-service's `go.mod` goes from `go 1.25.0` to `go 1.26.0`. CLAUDE.md allows this because the dependency requires it. The build image is already `golang:1.26-alpine`.
- New modules in user-service's graph (direct requirements of zitadel/oidc): `go-chi/chi/v5`, `go-jose/go-jose/v4`, `gorilla/securecookie`, `rs/cors`, `muhlemmer/gu`, `muhlemmer/httpforwarded`, `zitadel/schema`, `bmatcuk/doublestar/v4`, `go.opentelemetry.io/otel{,/trace,/metric}`, `golang.org/x/{oauth2,text,crypto,net}`. `golang/mock`, `google/go-github/v31`, `jeremija/gosubmit` and `stretchr/testify` appear in the module graph but are not linked unless imported. The plan checks the linked set with `go version -m` on the built binary.
- Gate before pinning (plan task A0): `govulncheck ./...` and `go mod verify` must be clean on user-service and mcp-server, and the result goes into the ADR.

### 4.3 What zitadel/oidc gives us, and what we build (read from v3.52.0 source, `pkg/op`)

| Need | Library | Prova code |
|---|---|---|
| Authorize, token, revocation and introspection endpoints, error format | **Yes** (`op.NewProvider`, plain `http.Handler`) | Mounted in user-service through Fiber's `adaptor` (already in Fiber v2) |
| Authorization code grant, single-use code | **Yes** | Storage: the code is stored hashed and deleted on exchange |
| PKCE verification | **Yes**: for `AuthMethodNone` clients the token endpoint refuses a missing verifier ("PKCE required") | `CreateAuthRequest` refuses any `code_challenge_method` other than `S256` and an empty challenge. The library alone would accept `plain`, which OAuth 2.1 and MCP forbid. |
| Refresh token grant | **Yes**: calls `TokenRequestByRefreshToken`, then `CreateAccessAndRefreshTokens(…, currentRefreshToken)` | **Rotation and reuse detection are ours**, in storage (§6.5) |
| Revocation (RFC 7009) | **Yes** (endpoint) | `RevokeToken` revokes the whole refresh family |
| Discovery | **Partly**: serves `/.well-known/openid-configuration` | Serve the same JSON at `/.well-known/oauth-authorization-server` (RFC 8414) from `op.CreateDiscoveryConfig`, plus `client_id_metadata_document_supported: true` |
| Custom scopes without `openid` | **Yes**: `ValidateAuthReqScopes` keeps scopes `client.IsScopeAllowed` accepts and doesn't require `openid` | `IsScopeAllowed` = the four Prova scopes |
| Loopback redirect with any port (RFC 8252) | **Yes** for `ApplicationTypeNative` clients | Clients whose redirect URIs are all loopback are typed native |
| JWT access tokens with our key and `aud` | **Yes** (`AccessTokenTypeJWT`; audience from the auth request's `GetAudience()`, signing key from storage) | Storage returns the existing user-service RSA key and `aud=["prova-mcp"]` |
| `resource` parameter (RFC 8707) | **No** (the auth request has no `resource` field) | A small wrapper on `/oauth/authorize` and `/oauth/token`: if `resource` is present it must equal `https://provaspace.app/mcp`, else `invalid_target` |
| Dynamic Client Registration (RFC 7591) | **No** | `POST /oauth/register` (§6.3) |
| Client ID Metadata Document | **No** | Resolver behind `GetClientByClientID` (§6.4) |
| Login and consent UI | **No** (redirects to `client.LoginURL(authRequestID)`) | Web page `/connect/authorize` + two user-service endpoints (§6.6) |

## 5. Architecture

```
Claude / ChatGPT / MCP client
   │  HTTPS
   ▼
Caddy (provaspace.app)
   ├─ /mcp, /.well-known/oauth-protected-resource*  ─► api-gateway ─► mcp-server
   ├─ /oauth/*, /.well-known/oauth-authorization-server ─► api-gateway ─► user-service (zitadel op)
   └─ /connect/authorize, /ai/confirm/:id (pages)    ─► web (Next.js)

mcp-server ──(user's MCP token)──► api-gateway /api/v1/...  ── MCP middleware: aud=prova-mcp, scope, allowlist
                                        ├─► ai-service      POST /matching/match, POST /ai/job-import/extract
                                        ├─► job-service     GET /jobs, GET /jobs/:id, POST /me/jobs/drafts/from-generation
                                        ├─► user-service    GET /profiles/me, GET /profiles/:username
                                        ├─► billing-service credits, quotes, run, generation + receipt
                                        └─► asset-service   POST /me/assets/drafts/from-generation (Phase C)
```

- **Every external request enters through the Gateway**, `/mcp` and `/oauth/*` included (CLAUDE.md). Plan task A1 is a spike that proves the Gateway proxies Streamable HTTP (a POST answered with `text/event-stream`, flushed event by event). If fasthttp's proxy buffers the stream, the fallback is a streaming proxy handler in the Gateway like the existing `wsProxy`. Bypassing the Gateway in Caddy is **not** a fallback; that would need its own ADR.
- **mcp-server holds no persistent state.** Quotes live in billing, drafts in job/asset services, grants in user-service. go-sdk keeps MCP transport sessions in memory (needed for elicitation, which is a server→client request inside a tool call). A restart drops them, the client reconnects, and nothing is lost. `ponytail:` one replica; sticky sessions would be needed for more than one.
- mcp-server calls the Gateway on the internal network (`http://api-gateway:8080`) and forwards the caller's bearer token unchanged. It never holds a token of its own for user data.

## 6. Authorization server (user-service)

### 6.1 Endpoints

| Path | Owner | Notes |
|---|---|---|
| `GET /.well-known/oauth-authorization-server` | user-service | RFC 8414. Issuer `https://provaspace.app` (env `OAUTH_ISSUER`). Lists `S256` only, `token_endpoint_auth_methods_supported: ["none"]`, `grant_types_supported: ["authorization_code","refresh_token"]`, `scopes_supported`, `registration_endpoint`, `client_id_metadata_document_supported: true` |
| `GET /oauth/authorize` | zitadel op + `resource` wrapper | Redirects to the consent page |
| `POST /oauth/token` | zitadel op + `resource` wrapper | Code exchange and refresh |
| `POST /oauth/revoke` | zitadel op | RFC 7009 |
| `POST /oauth/register` | Prova (§6.3) | RFC 7591, public clients only |
| `GET /api/v1/oauth/consent/:id` | Prova | Web token. What the consent page shows |
| `POST /api/v1/oauth/consent/:id` | Prova | Web token. `{decision: approve|deny, scopes[]}` |
| `GET /api/v1/me/connected-apps` · `DELETE /api/v1/me/connected-apps/:grant_id` | Prova | Web token. List and revoke |

Gateway limits (per IP; these routes have no account yet): `/oauth/token` 60/min, `/oauth/authorize` 30/min, `/oauth/register` 10/hour, discovery 120/min. Consent and connected-apps use the per-account 60/min.

Only public clients are supported (`token_endpoint_auth_method=none`). Client secrets, `private_key_jwt`, request objects, `jwks_uri`, implicit, password, client-credentials, device and token-exchange grants are all off. As a result no client-supplied JWS or JWK is ever parsed.

### 6.2 Scopes

| Scope | Allows | Consent text (vi) |
|---|---|---|
| `search` | Search jobs and freelancers, read public profiles, read own profile skills (to match jobs) | Tìm job và freelancer |
| `credits` | Read Credit balance and Credit history | Xem số dư và lịch sử Credit |
| `ai.generate` | Ask for a quote, read quote status, run a **confirmed** quote, read own generations, extract document text | Yêu cầu AI Prova xử lý nội dung (mỗi lần tốn Credit đều phải bạn xác nhận) |
| `drafts.create` | Create a job or asset draft from a succeeded generation | Tạo bản nháp job/asset (bạn vẫn xem lại và tự đăng trên Prova) |

`ai.generate` never spends a Credit by itself: running needs a quote confirmed by a human (§8). The token's `scope` claim is the approved subset. A client asking for a scope outside the four has it dropped (library behaviour); a request left with none is refused with `invalid_scope`.

### 6.3 Dynamic Client Registration (`POST /oauth/register`)

Accepted body (other RFC 7591 fields are ignored and not echoed): `client_name`, `redirect_uris`, `grant_types`, `response_types`, `token_endpoint_auth_method`, `scope`, `client_uri`, `logo_uri`.

Validation: `token_endpoint_auth_method` absent or `none`; `grant_types` ⊆ {`authorization_code`, `refresh_token`}; `response_types` = [`code`]; 1–5 `redirect_uris`, each either `https://` with a host and no fragment, userinfo or wildcard, or a loopback `http://127.0.0.1|[::1]|localhost[:port]/path`. Custom schemes are refused. `client_name` is 1–100 chars after NFC and control-char stripping, rendered as text only. `client_uri` and `logo_uri` are stored but **never fetched or shown as images** (no SSRF, no tracking pixel); the consent page shows the host of the redirect URI instead.

Response `201` with a random `client_id` (`dcr_` + 22 base64url chars). No `client_secret` and no registration access token (RFC 7592 management isn't supported). The registering IP is stored only as a salted hash for abuse review. A DCR client that never gets a grant is deleted after 30 days by the existing user-service sweep loop.

### 6.4 Client ID Metadata Document resolver

A `client_id` that is an `https://` URL with a path is a CIMD client. `GetClientByClientID` resolves it:

1. **Cache**: row in `oauth_clients` with `kind='cimd'`. Reuse it while `fetched_at + ttl > now`, where `ttl` = the response's `Cache-Control: max-age` clamped to [5 min, 24 h], default 1 h. A failed refresh keeps the last good document for at most 24 h past its TTL, then the client is refused.
2. **Fetch guard (SSRF)**:
   - `https` only, port 443 only, no userinfo, URL ≤ 512 chars.
   - The host is resolved, and the connection is made **to the vetted IP** through a custom `DialContext` that checks the IP actually dialled. This also defeats DNS rebinding.
   - Refused ranges: loopback, private (RFC 1918), CGNAT 100.64/10, link-local 169.254/16 and fe80::/10 (cloud metadata included), ULA fc00::/7, multicast, unspecified, 0/8, IPv4-mapped forms of all of these, and Docker's own networks.
   - No redirects, 3 s connect and 5 s total timeout, body ≤ 64 KiB, `Content-Type` must be `application/json`.
   - Concurrent fetches of one URL share one request (a mutex-guarded in-flight map in the resolver; `ponytail:` per process, fine with one user-service replica). Total CIMD fetches are capped at 30/min per gateway IP.
3. **Validation**: JSON object; `client_id` **byte-equal** to the URL; `client_name` and `redirect_uris` present; the same redirect and name rules as DCR; `token_endpoint_auth_method` absent or `none`; any `jwks`/`jwks_uri` is ignored. An invalid document → `invalid_client`, nothing cached.
4. **Display**: the consent page shows the `client_name` *and* the document's host (e.g. "Claude · claude.ai"), labelled "đã xác minh tên miền". DCR clients are labelled "ứng dụng tự đăng ký, chưa xác minh".

### 6.5 Tokens, rotation and reuse detection

**Access token**: RS256 JWT signed with user-service's current `kid` (same JWKS as web tokens).
- `iss` = `freelance-digital/user-service` (unchanged, so `goauth` verifies it).
- `aud` = `["prova-mcp"]`, `exp` = 15 min.
- Claims: `account_id`, `username`, `tv`, `wallet`, `client_id`, `scope`, `jti`.
- `roles` holds only non-privileged roles; `permissions` and admin roles are **never** copied in. An admin who connects an app gets a plain-user token.

`goauth.AccessClaims` gains `Scope string` and `ClientID string` (`omitempty`, backward compatible).

**Refresh token**: 256-bit random opaque string, stored as SHA-256. Tables (user-service migration):

```
oauth_grants          id, account_id, client_id, scopes[], created_at, last_used_at, revoked_at
                      UNIQUE (account_id, client_id) WHERE revoked_at IS NULL; index account_id
oauth_refresh_tokens  id, family_id, grant_id, token_hash UNIQUE, parent_id, status (active|rotated|revoked),
                      family_expires_at, created_at, used_at; index family_id, grant_id
```

- A family starts at code exchange with `family_expires_at = now + 7 days`. Rotation never extends it, so a connection is re-consented at least weekly.
- **Rotation** (`CreateAccessAndRefreshTokens` with `currentRefreshToken`), in one transaction:
  1. `SELECT … FOR UPDATE` the current row by hash.
  2. If `status = active` and the family hasn't expired: set it to `rotated` with `used_at = now`, then insert the child (`active`, same family, same `family_expires_at`).
  3. Otherwise go to reuse handling.
- **Reuse detection**: if a presented refresh token is `rotated`, whether seen in `TokenRequestByRefreshToken` or under the row lock above:
  - In one transaction, set every row of the family to `revoked` and write an audit event `oauth.refresh_reuse` (account, client, family) through the existing `audit_writer`.
  - Return `invalid_grant`.
  - The grant stays, but the client must authorize again.
- **Concurrency**: two refreshes with the same token are serialised by the row lock. The second one sees `rotated` and revokes the family. This is strict and deliberate (no grace window). The cost is that a client whose refresh response was lost must reconnect.
- **Revocation**: `RevokeToken` with a refresh token revokes its family. Revoking a connected app sets `oauth_grants.revoked_at` and revokes all its families in one transaction.
- Access tokens already issued stay valid until `exp` (≤ 15 min), the same as web tokens today.

### 6.6 Login and consent

1. The client opens `/oauth/authorize?...`. op validates the client, redirect URI, scopes, PKCE (S256) and `resource`, stores the auth request (10 min), and redirects to `https://provaspace.app/connect/authorize?id=<auth_request_id>`.
2. The web page requires the normal Prova session. If the user isn't signed in, the existing login runs (Privy or email OTP) and comes back to this URL. `/oauth/callback` is already taken by Google login, so the consent page uses `/connect/*`.
3. The page calls `GET /api/v1/oauth/consent/:id` (web token). It shows the client name and verified host, the redirect host, and one checkbox per requested scope (all ticked; the user may untick any, but not all).
4. **MFA**: if the account has TOTP enabled, the approve body must carry `mfa_code`, checked with the existing `AuthUsecase.stepUp` (attempt counter, TOTP replay protection, recovery code, `mfa.failed` audit). A missing code returns `403 MFA_STEP_UP_REQUIRED` and the page asks for it; a wrong code returns the existing MFA error.
5. **Approve**, in one transaction: bind `account_id` to the auth request, store the approved scopes, upsert `oauth_grants`. The response carries op's callback URL, which issues the single-use code to the client's `redirect_uri`. **Deny** redirects with `error=access_denied`.
6. A banned or deleted account cannot approve, and an existing grant of such an account stops refreshing (checked in `TokenRequestByRefreshToken`).

**Connected apps** (web settings): name, verified host or "chưa xác minh", scopes, connected date, last used, and a "Ngắt kết nối" button.

## 7. Gateway

- New `middleware.MCPAuth(scope)`: a second `goauth.Verifier` with `Audience: "prova-mcp"` (same JWKS, cache and HMAC signer). It checks that the token's `scope` contains `scope`, then forwards `X-User-*` exactly like `RequireAuth`. A missing or invalid token → `401` with `WWW-Authenticate: Bearer resource_metadata="https://provaspace.app/.well-known/oauth-protected-resource/mcp"`. A missing scope → `403` with `WWW-Authenticate: Bearer error="insufficient_scope", scope="<scope>"`.
- New `middleware.WebOrMCP(scope)` for routes the web also uses: a token with `aud=fdasmart-api` goes through `RequireAuth` (or `OptionalAuth`) as today, and a token with `aud=prova-mcp` goes through `MCPAuth(scope)`. It reads `aud` from the unverified payload only to choose a verifier; each verifier then fully checks signature, `iss`, `aud` and `exp`.
- **Allowlist.** These are the only routes a `prova-mcp` token can reach:

| Route | Scope | Limit (per account) |
|---|---|---|
| `GET /api/v1/jobs`, `GET /api/v1/jobs/:id` | `search` | 120/min |
| `GET /api/v1/profiles/:username`, `GET /api/v1/profiles/me` | `search` | 120/min |
| `POST /api/v1/matching/match` | `search` | `aiPerMinute` (30) |
| `GET /api/v1/billing/me`, `GET /api/v1/billing/credits/transactions` | `credits` | 60/min |
| `POST /api/v1/billing/ai/quotes`, `GET /api/v1/billing/ai/quotes/:id`, `POST /api/v1/billing/ai/quotes/:id/run`, `GET /api/v1/billing/ai/generations/:id` (+ receipt) | `ai.generate` | 30/min |
| `POST /api/v1/billing/ai/quotes/:id/confirm-elicited` | `ai.generate` + mcp-server signature (§8.3) | 30/min |
| `POST /api/v1/ai/job-import/extract` | `ai.generate` | 10/min |
| `POST /api/v1/me/jobs/drafts/from-generation` | `drafts.create` | 20/min |
| `POST /api/v1/me/assets/drafts/from-generation` (Phase C) | `drafts.create` | 20/min |

- Every other route keeps `RequireAuth`/`OptionalAuth`, whose verifier enforces `aud=fdasmart-api`, so a `prova-mcp` token gets `401` there. In particular, `POST /api/v1/billing/ai/quotes/:id/confirm` (web confirm) and all `/oauth/consent` and `/me/connected-apps` routes are **web-token only**. A model holding an MCP token cannot confirm its own quote or approve its own consent.
- `/mcp` and `/.well-known/oauth-protected-resource*` proxy to mcp-server with a per-IP limit of 300/min (token checks happen in mcp-server and again on every API call).
- **Guard test**: a table test walks the Gateway's whole route table with a valid `prova-mcp` token carrying all four scopes. It expects `401`/`403` on every route not in the allowlist, so a route added later fails the test until someone decides.

## 8. Quote → confirmation → run (billing-service)

### 8.1 Table (billing migration)

```
billing.ai_quotes
  id UUID PK, account_id UUID NOT NULL, action TEXT NOT NULL REFERENCES ai_actions(code),
  input TEXT NOT NULL, lang TEXT NOT NULL DEFAULT '', input_hash BYTEA NOT NULL, cost INT NOT NULL CHECK (cost > 0),
  client_id TEXT NOT NULL,                    -- the OAuth client that asked (X-User-Client, signed by the gateway)
  status TEXT NOT NULL CHECK (status IN ('pending','confirmed','consumed','expired','cancelled')),
  confirm_channel TEXT CHECK (confirm_channel IN ('elicitation','web')),
  created_at, expires_at (= created_at + 10 min), confirmed_at, consumed_at,
  generation_id UUID UNIQUE REFERENCES ai_generations(id)
  index (account_id, created_at DESC); partial index (expires_at) WHERE status IN ('pending','confirmed')
```

`input_hash` uses the same formula as `ai_generations.input_hash` (`sha256(action \n lang \n input)`), so a quote and its generation can be matched. The existing sweep sets `pending`/`confirmed` quotes past their window to `expired` and clears `input` of expired and consumed quotes after 24 h (the same lifetime as generation outputs, ADR-048).

`client_id` reaches billing as `X-User-Client`. The Gateway signs it together with the existing identity headers: `HeaderSigner` gains one field, and both the gateway and `goauth.InternalAuth` are updated in the same change.

### 8.2 States

```
pending ──confirm (web | elicitation)──► confirmed ──run──► consumed (generation_id set)
   │                                         │
   ├─ now > expires_at ──► expired           └─ now > confirmed_at + 10 min ──► expired
   └─ user cancels (web page / elicitation decline) ──► cancelled
```

- `POST /billing/ai/quotes {action, input, lang}` (MCP): price it with the existing `CreditCost`, read the balance, insert `pending`. Return `{quote_id, action, cost, balance, expires_at, confirm_url}`. No Credit moves. The input is capped by the action's existing limits. An action not in the MCP list (`job_import`, `job_suggest_skills`, `job_suggest_deliverables`, `asset_draft_fill`) → `400`.
- `POST /billing/ai/quotes/:id/confirm` (**web token only**) and `POST …/confirm-elicited` (§8.3), in one transaction: `UPDATE … SET status='confirmed', confirm_channel=$c, confirmed_at=now WHERE id=$1 AND account_id=$2 AND status='pending' AND expires_at > now`. Zero rows → `409 QUOTE_NOT_CONFIRMABLE` with the current status. A quote can be confirmed once, only by its owner, only before it expires.
- `POST /billing/ai/quotes/:id/run` (MCP), in one transaction:
  1. `SELECT … FOR UPDATE` the quote of this account.
  2. If `consumed`, return the same `generation_id` (idempotent replay).
  3. If not `confirmed`, or `now > confirmed_at + 10 min` → `409`.
  4. Otherwise call the existing `Generate` logic with `IdempotencyKey = "quote:" + quote_id`, `ExpectedCost = quote.cost` and the **stored** input. The run endpoint takes no body, so the input that runs is exactly the one that was confirmed.
  5. Set `consumed` and `generation_id`.
  
  `ErrCostChanged` (an admin changed the price) → quote `expired`, `409 COST_CHANGED`. `ErrInsufficientCredits` → `402`, and the quote stays `confirmed` until its window ends.
- **Double charge is impossible by construction**: the row lock serialises concurrent runs, `UNIQUE(generation_id)` and `UNIQUE(account_id, idempotency_key)` make a retry return the first generation, and settlement stays the existing once-only `Complete`.
- The web page `/ai/confirm/:id` shows the action's name, cost, balance after the run, the requesting app's name, the input (first 2,000 chars, with a "xem toàn bộ" toggle) and the expiry countdown. Its buttons are "Xác nhận dùng N Credit" and "Huỷ". A quote of another account is `404`.

### 8.3 Elicitation path

Inside `quote_ai_generation`, after the quote is created:

1. If the client declared `elicitation` (form mode) in its capabilities, mcp-server sends `elicitation/create` with the message "Dùng **N Credit** cho «tên action»? Số dư hiện tại: B. Hết hạn lúc HH:MM." and one boolean field `confirm`.
2. On `accept` with `confirm=true`, mcp-server calls `POST /billing/ai/quotes/:id/confirm-elicited` with the user's token **and** the header `X-MCP-Confirmation: <ts>.<hmac>`, where `hmac = HMAC-SHA256(MCP_CONFIRM_SECRET, quote_id | account_id | ts)`. Billing checks the HMAC and that `ts` is within 60 s. The secret is shared only by mcp-server and billing (same pattern as `INTERNAL_HMAC_SECRET`). Anyone else holding an MCP token, including the client app itself, cannot call this route successfully: only mcp-server can, and only after the client returned the user's answer to an elicitation.
3. On `decline` → the quote is `cancelled`. On `cancel`, an error or no elicitation support → the quote stays `pending`, and the tool result gives the `confirm_url` and asks the user to open it.

What this trusts and what it doesn't: the elicitation answer comes from the client application's own UI, not from the model. We trust the client app to show the form to the human, as we trust a browser to show our web page. We never trust a tool argument or a model-written "the user agreed".

## 9. Generation receipts and drafts

### 9.1 Receipt format

A compact **JWS** (`EdDSA`/Ed25519) built with `golang-jwt/jwt/v5`, which `go-auth` already depends on. The code lives in `packages/go-auth/receipt.go`, so billing signs and job/asset services verify with one implementation.

```
header  {"alg":"EdDSA","typ":"prova-gen-receipt+jwt","kid":"<key id>"}
payload {"sv":1,                                   // schema_version
         "iss":"prova/billing-service",
         "aud":["job-service"] | ["asset-service"], // chosen by action
         "sub":"<account_id>",
         "jti":"<generation_id>",
         "act":"job_import" | "asset_draft_fill",
         "st":"succeeded",
         "oh":"<hex sha256 of output>",
         "iat":<finished_at>, "exp":<finished_at + 24 h>}
```

- **Canonical serialization**: the signature covers the exact base64url bytes of header and payload (JWS), so the verifier never re-serializes JSON and needs no canonical-JSON scheme. The one value that must be reproduced is `oh`: SHA-256 over the **UTF-8 bytes of the output string exactly as stored** in `ai_generations.output` (after `Complete`'s trim), lowercase hex. The draft endpoint hashes the output string it receives with the same rule.
- **Issuance**: `GET /billing/ai/generations/:id` adds `receipt` only when `status='succeeded'`, the action is one of the two draftable actions, and the output hasn't been purged. Failed, pending or other-action generations never get one.
- **Expiry**: `exp = finished_at + 24 h`, equal to `OutputTTL`. After that, the output is gone and so is the chance to create a draft.

### 9.2 Keys and rotation

- Private key: billing only, env `GEN_RECEIPT_SIGNING_KEY` (PKCS#8 PEM) + `GEN_RECEIPT_KID`. Vault in production, as with other secrets. Never in git or logs.
- Public keys: job-service and asset-service get `GEN_RECEIPT_PUBLIC_KEYS` = a JSON object `{kid: base64 raw Ed25519 public key}`. This is static config, read at start, with **no runtime fetch**, so there is no service-to-service call.
- `kid` = first 16 hex chars of `sha256(public key)`.
- **Rotation**:
  1. Add the new public key to both verifiers and deploy.
  2. Switch billing to the new private key and kid, and deploy.
  3. After 24 h (the longest receipt lifetime), remove the old public key.
  
  Emergency revocation: remove the kid from verifiers at once. Unused receipts signed with it can't be used, and the user re-runs. That costs Credits, accepted for a key-compromise event.
- **Verification** (`goauth.VerifyReceipt`), in order:
  1. `alg == EdDSA` (refuse anything else, `none` included).
  2. `typ` matches.
  3. Known `kid`.
  4. Signature.
  5. `iss`.
  6. `aud` contains this service.
  7. `sv == 1`.
  8. `exp` in the future (≤ 60 s skew) and `iat` not in the future.
  9. `st == "succeeded"`.
  10. `act` is the action this endpoint accepts.
  11. `sub` == the caller's `X-User-ID` (from the gateway's HMAC-verified headers).
  12. `sha256(output) == oh`.
  
  Each failure is its own error code. The response never says which key or claim was wrong beyond the code.

### 9.3 Draft endpoints

`POST /api/v1/me/jobs/drafts/from-generation` (job-service) and `POST /api/v1/me/assets/drafts/from-generation` (asset-service, Phase C), body `{receipt, output}`:

1. Verify the receipt (§9.1–9.2).
2. Parse `output` with the action's schema (the same JSON ai-service produced). Map only schema fields to draft fields. Fields with `status = unclear` or a `null` value stay empty (ADR-059 D3: budget, level and project type are never invented).
3. In one transaction: insert the draft through the existing usecase validation (`JobUsecase.CreateDraft` / the asset draft path) with `source_generation_id = jti`. A unique index `UNIQUE (source_generation_id) WHERE source_generation_id IS NOT NULL` enforces one draft per generation.
4. On a unique violation, look up the existing draft and return `409 DRAFT_ALREADY_EXISTS` with `{draft_id, status, url}`, even if that draft was later soft-deleted (then `status = deleted`).
5. Return `201 {draft_id, status: "draft", url}`. `url` opens the post-job wizard (or the asset upload screen) in edit mode for that id. The plan fixes the exact deep link for the dashboard's screen ids.

mcp-server never takes `output` or `receipt` from the model. `create_job_draft(generation_id)` fetches `GET /billing/ai/generations/:id` itself (with the user's token) and posts the `{receipt, output}` it got. The model can only pick *which* of the user's generations to use.

Drafts don't count toward plan limits (ADR-048 D16). Publishing stays the existing web button with its checks (plan limits, NDA confirm, moderation).

**Phase C change in Module 03**: `UploadUsecase.CreateDraft` needs file name, size, SHA-256 and a wallet today, and opens a multipart upload at once. The from-generation path creates the asset in `DRAFT` **without** an upload session. A new `POST /api/v1/assets/:id/upload-session {file_name, file_size, sha256}` (web, owner only, `DRAFT` only) opens it later, reusing the existing plan code. The state machine doesn't change (`DRAFT → PENDING` still happens only on `upload-complete`). The wallet rule stays: without a wallet → `400 WALLET_REQUIRED`, and the tool tells the user to connect one on Prova Web. The plan's Phase C starts by reading `services/asset-service/HANDOVER.md` and checking every DRAFT-only invariant (abandon sweep, `asset_status_history`, ETag) against a file-less draft.

### 9.4 New AI action `asset_draft_fill` (Phase C)

- Billing migration: `INSERT INTO billing.ai_actions` → `asset_draft_fill`, flat **50 Credits** (the same as `job_import`, a whole form; editable in admin).
- ai-service, `app/assist/`: strict JSON schema with `title` (≤ asset-service limit), `description`, `category` (enum of asset-service categories), `asset_type` (enum), `tags` (tech stack, version notes; ≤ asset-service tag limits), `license` (enum of ADR-050 tiers, `unclear` allowed), `suggested_price_vnd` and `missing[]`. It follows the same evidence rule as `job_import`: price and license only `found` or `unclear`.
- `suggested_price_vnd` is shown to the user in the tool result and **not stored** in the draft: an asset gets a price only after `REGISTERED` (Module 03). When the document states no price, the tool adds the existing pricing baseline for the category as "giá tham khảo" (ADR pricing: median per subcategory).

## 10. MCP tools (mcp-server)

| Tool | Scope | Calls | Annotations |
|---|---|---|---|
| `search_freelancers(query, skills[], level?, top_k≤20)` | `search` | `POST /matching/match` | read-only |
| `search_jobs(query?, category?, skills[]?, use_my_skills?, page?)` | `search` | `GET /jobs` (+ `GET /profiles/me` for `use_my_skills`) | read-only |
| `get_job(job_id)` · `get_freelancer(username)` | `search` | `GET /jobs/:id` · `GET /profiles/:username` | read-only |
| `get_credit_balance()` · `list_credit_transactions(page?)` | `credits` | billing | read-only |
| `extract_document_text(file_base64, file_name)` | `ai.generate` | `POST /ai/job-import/extract` (free, ≤ 4 MB) | read-only |
| `quote_ai_generation(action, input, lang?)` | `ai.generate` | create quote, then elicitation (§8.3) | not read-only, not destructive |
| `get_quote(quote_id)` | `ai.generate` | `GET /billing/ai/quotes/:id` | read-only |
| `run_ai_generation(quote_id)` | `ai.generate` | `POST …/run` | not read-only, idempotent |
| `get_ai_generation(generation_id)` | `ai.generate` | `GET /billing/ai/generations/:id` (output shown, receipt hidden) | read-only |
| `create_job_draft(generation_id)` · `create_asset_draft(generation_id)` (C) | `drafts.create` | §9.3 | not read-only, idempotent |

- Tool descriptions say, in plain words, that a cost needs the user's own confirmation, that drafts are only reviewed and published on Prova Web, and that a budget is never guessed.
- Results are short JSON (`structuredContent`) plus one text line. Errors map the gateway envelope's `error.code` to a tool error with a one-sentence Vietnamese/English next step (e.g. `402` → "Không đủ Credit: cần N, còn B. Mua thêm tại …/billing").
- Protected Resource Metadata (RFC 9728) at `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp`:

```json
{"resource": "https://provaspace.app/mcp",
 "authorization_servers": ["https://provaspace.app"],
 "scopes_supported": ["search", "credits", "ai.generate", "drafts.create"],
 "bearer_methods_supported": ["header"]}
```

- `/mcp` without a valid `prova-mcp` token → `401` + `WWW-Authenticate` (as in §7), checked offline with `goauth.Verifier`.
- Logs: tool name, status, latency, account id. Never tokens, inputs, outputs, receipts or file contents.

## 11. Client compatibility (verify each, assume nothing)

| Client | Registration | Callback | Elicitation | Cost confirmation in practice |
|---|---|---|---|---|
| Claude Code | CIMD (declares `http://localhost/callback`, `http://127.0.0.1/callback`, port ignored) | loopback | Form mode in interactive sessions | Elicitation. Headless/non-interactive → web link |
| Claude web / desktop / mobile | CIMD hosted by Anthropic (DCR also offered) | `https://claude.ai/api/mcp/auth_callback` (allow `https://claude.com/api/mcp/auth_callback` too) | Not declared (per trackers, unverified) | Web link |
| ChatGPT (developer mode / apps) | CIMD preferred, DCR supported | `https://chatgpt.com/connector/oauth/{callback_id}` | Unverified (sources conflict) | Elicitation if declared, else web link |
| MCP Inspector | DCR | loopback | Yes | Conformance testing |

The server reads the client's declared capabilities at runtime and never branches on the client's name. Each row is a UAT item in the plan (connect, consent with one scope unticked, search, quote → confirm → run, draft, refresh after 15 min, revoke in connected apps, reconnect). The real result goes into ADR-060.

## 12. Errors and edge cases

| Case | Result |
|---|---|
| MCP token on a web route | `401` (audience) |
| MCP token missing the scope | `403 insufficient_scope` |
| Quote of another account | `404` |
| Confirm after expiry, twice, or by another account | `409 QUOTE_NOT_CONFIRMABLE` / `404` |
| Run unconfirmed, expired or cancelled quote | `409` with status |
| Run twice / concurrently | Same `generation_id`, one hold |
| Price changed between quote and run | `409 COST_CHANGED`, nothing held |
| Not enough Credits at run | `402`, quote stays confirmed until its window ends |
| Generation failed / timed out | No receipt; billing already refunded (ADR-048) |
| Draft from a pending, failed or other-account generation, or a wrong action | `409 GENERATION_NOT_SUCCEEDED` / `404` / `400 WRONG_ACTION` (receipt check) |
| Tampered output, receipt, kid or alg | `400 RECEIPT_INVALID` (code only) |
| Second draft from the same generation | `409 DRAFT_ALREADY_EXISTS` + existing draft |
| Output purged (> 24 h) | `410 GENERATION_EXPIRED` |
| Refresh token reused | Family revoked, `invalid_grant`, audit event |
| CIMD URL private, redirecting, slow, too big or mismatched | `invalid_client`, nothing cached |
| Account banned or deleted | Consent refused; refresh refused |

## 13. Testing

Tests are written with the code. Go names follow `TestUsecaseName_Scenario_ExpectedResult`, and usecase coverage stays ≥ 80 %.

- **OAuth storage (user-service, integration with test DB)**:
  - code is single-use;
  - PKCE `plain`/missing is refused;
  - `resource` mismatch → `invalid_target`;
  - rotation issues a child token and marks the parent `rotated`;
  - **reuse** of a rotated token revokes the whole family and audits it;
  - **10 concurrent refreshes** with one token give exactly one success and a revoked family;
  - refresh past `family_expires_at` is refused;
  - revoking a connected app kills all its families;
  - a banned account can't refresh;
  - admin roles and permissions never reach an MCP token.
- **DCR**: every validation rule from §6.3 has its own case (secret method, implicit grant, custom scheme, wildcard, fragment, userinfo, 6 URIs, control chars in name). The rate limit is tested too.
- **CIMD resolver** (`httptest` TLS server plus a fake resolver):
  - private, loopback, link-local, CGNAT, ULA and IPv4-mapped IPs are refused;
  - a DNS answer that changes between lookup and dial is refused at dial time;
  - redirect refused, timeout, >64 KiB, wrong content type;
  - `client_id` mismatch (trailing slash included);
  - `Cache-Control` clamping and stale-on-error up to 24 h;
  - singleflight: 20 concurrent lookups make one fetch.
- **Gateway**: route-table guard test (§7); `WebOrMCP` picks the verifier by `aud` and still fully verifies; `alg=none` and a web token signed with an unknown `kid` fail; scope checks.
- **Billing**:
  - quote → web confirm → run;
  - confirm twice, expired, other account, MCP token on the web confirm route;
  - `confirm-elicited` with a bad, old or other-quote HMAC;
  - **10 concurrent runs** → one generation, one hold;
  - run after `COST_CHANGED`;
  - `402` keeps the quote;
  - sweep expiry and input purge;
  - receipt only for succeeded draftable actions.
- **Receipts (`go-auth`)**: one test per verification step in §9.2 (alg `none`/`HS256`/`RS256`, unknown kid, wrong `aud`, `sv=2`, expired, future `iat`, `st` failed, wrong `act`, other `sub`, one changed byte of output, trailing whitespace in output). Rotation: old and new kid both verify while both are configured.
- **Drafts**: valid receipt → draft with `source_generation_id`; same generation twice → `409` with the first id, including **10 concurrent creates**; soft-deleted draft → `409` with `status=deleted`; unclear budget, level and type stay empty; output with extra fields ignored.
- **mcp-server**: tool → gateway calls against a fake gateway; elicitation accept, decline and cancel, and a client without elicitation (→ `confirm_url`); model-supplied `confirmed: true` in arguments has no effect (schema rejects unknown fields); no token or receipt in logs (log capture test).
- **ai-service (Phase C)**: pytest for `asset_draft_fill` schema, evidence rule and clamping, in the style of the ADR-059 tests.
- **E2E**: a scripted MCP client (go-sdk client) runs DCR → authorize (test consent helper) → token → search → quote → web confirm → run (ai-service stubbed) → draft → refresh → reuse attack → revoke, against `make up`.
- **Playwright**: consent page (untick a scope, MFA step-up, deny), confirm page (confirm, cancel, expired), connected apps (revoke).
- **Manual UAT**: §11 matrix on staging.

## 14. Phases (each stops for owner approval)

| Phase | Delivers | Exit check |
|---|---|---|
| **A — Connect and search** | A0 dependency gate · A1 Gateway SSE spike · user-service OAuth (op, storage, rotation and reuse, DCR, CIMD, consent API) · web `/connect/authorize` + connected apps · gateway `MCPAuth`/`WebOrMCP` + guard test · mcp-server skeleton (PRM, 401, tools: search, profiles, credits, extract) · Caddy routes | Claude Code and MCP Inspector connect and search on local; tests green |
| **B — Credits, AI and job drafts** | `ai_quotes` + confirm (web, elicitation) + run · `/ai/confirm/:id` page · receipts in `go-auth` + billing issuance · job-service `source_generation_id` + from-generation endpoint · tools `quote/get_quote/run/get_ai_generation/create_job_draft` | E2E script green; concurrency tests green |
| **C — Asset drafts** | `asset_draft_fill` (billing + ai-service) · Module 03 file-less draft + `upload-session` · `create_asset_draft` | Asset E2E + HANDOVER invariants rechecked |
| **D — Clients and docs** | §11 UAT on staging (Claude web/desktop, ChatGPT) · ADR-060 Accepted · CLAUDE.md/AGENTS.md lines · HANDOVER updates (billing, job, asset) · runbook `docs/runbooks/mcp-connect.md` | Owner UAT |

## 15. Consequences

- One more small container (mcp-server, target ≤ 40 MB RSS) on the A1 host; user-service grows by the op handler.
- user-service moves to `go 1.26.0` in `go.mod`.
- Every AI run through MCP costs the same Credits as on the web; searching, reading credits, extracting text and creating drafts are free.
- A client without elicitation means one trip to Prova Web per paid run, which is the price of a server-verifiable confirmation.
- Strict refresh reuse detection means a client that loses a refresh response has to reconnect.
- The connect flow needs the web session, so a user must sign in to Prova at least once a week per connected app (7-day family).
