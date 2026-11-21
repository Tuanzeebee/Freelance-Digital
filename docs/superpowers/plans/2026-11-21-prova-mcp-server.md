# Prova MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (owner rule: native execution, no subagents, stop after each phase for owner approval). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users connect Claude Code, Claude and ChatGPT to their Prova account over MCP to search, run Prova AI after a server-verified cost confirmation, and create drafts that are reviewed and published on Prova Web.

**Architecture:** user-service becomes an OAuth 2.1 authorization server (zitadel/oidc `op` + Prova storage, DCR, CIMD, consent). The Gateway accepts `aud=prova-mcp` tokens only on an allowlist with per-route scopes. A thin stateless `services/mcp-server` (go-sdk) maps tools to Gateway calls. Billing owns quotes, confirmation and signed Ed25519 generation receipts, which job/asset services verify offline to create drafts.

**Tech Stack:** Go 1.26 toolchain + Fiber v2, `github.com/zitadel/oidc/v3` v3.52.0, `github.com/modelcontextprotocol/go-sdk` v1.8.0, `golang-jwt/jwt/v5` (existing), PostgreSQL 16 + golang-migrate, Next.js 14 (web pages), Python/FastAPI (ai-service, Phase C), Caddy.

**Spec:** `docs/superpowers/specs/2026-11-21-prova-mcp-server-design.md` (sections cited as §N).

## Global Constraints

- Pin exactly `github.com/zitadel/oidc/v3 v3.52.0` and `github.com/modelcontextprotocol/go-sdk v1.8.0`; no other new module. user-service `go.mod` → `go 1.26.0`; no stray `toolchain` line after `go mod tidy`.
- OAuth: public clients only (`token_endpoint_auth_method=none`), PKCE `S256` only, grants `authorization_code` + `refresh_token` only; no client secrets, `private_key_jwt`, request objects or `jwks_uri`.
- Access token: RS256, existing user-service keys, `iss=freelance-digital/user-service`, `aud=["prova-mcp"]`, 15 min; roles without admin, no permissions.
- Refresh: opaque 256-bit, SHA-256 stored, family absolute expiry 7 days, strict reuse detection (no grace window).
- Scopes exactly: `search`, `credits`, `ai.generate`, `drafts.create`.
- Resource URL `https://provaspace.app/mcp`; issuer `https://provaspace.app` (env `OAUTH_ISSUER`, `MCP_RESOURCE_URL`).
- Quote lifetime 10 min to confirm; run within 10 min of confirmation; MCP actions: `job_import`, `job_suggest_skills`, `job_suggest_deliverables`, `asset_draft_fill`.
- Receipt: JWS `EdDSA`, `typ=prova-gen-receipt+jwt`, claims `sv=1, iss=prova/billing-service, aud, sub, jti, act, st, oh, iat, exp=finished_at+24h`; draftable actions `job_import` (aud `job-service`), `asset_draft_fill` (aud `asset-service`).
- Every Go error wrapped `fmt.Errorf("pkg.Func: %w", err)`; layers handler → usecase → repository → entity; multi-step writes in one transaction; schema changes only via migrations; API envelope unchanged.
- Never log tokens, codes, inputs, outputs, receipts, file contents or MFA codes.
- No service → service calls: mcp-server → Gateway only; job/asset never call billing.
- Go tests run with `bash scripts/go-test.sh <service> [go test args]` (Docker, throwaway Postgres); never against the dev DB. Test names `TestUsecaseName_Scenario_ExpectedResult`; usecase coverage ≥ 80 %.
- Stop at the end of each Phase (A, B, C, D) for owner approval before starting the next.

## Review Focus

1. **A client retries a refresh after a network drop** (same token, two requests seconds apart): the second request revokes the family. Users will see "reconnect", not a silent loop. Pinned in Task A4 (`TestRefresh_RetryAfterLostResponse_FamilyRevokedAndClientGetsInvalidGrant`) and documented in the runbook (Task D2).
2. **Unicode and whitespace in AI output** (Vietnamese NFC/NFD, trailing newline): `oh` must match byte-for-byte between billing and job-service. Pinned in Task B4 (`TestVerifyReceipt_VietnameseOutputRoundTrip_OK`, `TestVerifyReceipt_TrailingNewlineAdded_OutputHashMismatch`).
3. **Large or odd tool inputs from the model** (20k-char input, empty input, `lang="fr"`, unknown action): quote creation must answer `400` with a readable message, not 500. Pinned in Task B1 (`TestQuote_InvalidInputs_ValidationError`, table-driven).
4. **The user opens the confirm link in a browser signed in to another Prova account**: `404`, and the page says which account it expects to be signed in. Pinned in Task B3 (Playwright `confirm page other account shows not-found hint`).
5. **The CIMD host is down while a user already connected**: the cached document keeps refresh working for up to 24 h past its TTL. After that the client is refused with a clear `invalid_client` description. Pinned in Task A3 (`TestCIMD_FetchFailsWithinStaleWindow_UsesCache`, `TestCIMD_FetchFailsPastStaleWindow_InvalidClient`).

---

## File map

| Area | Files |
|---|---|
| go-auth | `packages/go-auth/goauth.go` (claims `Scope`, `ClientID`), `packages/go-auth/internal_hmac.go` (+client header), `packages/go-auth/receipt.go` (+`_test`) |
| user-service | `migrations/0023_oauth.{up,down}.sql`, `internal/entity/oauth.go`, `internal/repository/oauth_repo.go`, `internal/oauthsrv/{provider.go,storage.go,client.go,cimd.go,dcr.go,resource.go,discovery.go}`, `internal/usecase/oauth_consent.go`, `internal/handler/oauth_consent_handler.go`, `main.go` (mount) |
| api-gateway | `internal/middleware/mcp.go` (+`_test`), `internal/proxy/proxy.go` (routes), `internal/proxy/mcp_guard_test.go` |
| mcp-server (new) | `services/mcp-server/{main.go,go.mod,Dockerfile}`, `internal/gateway/client.go`, `internal/tools/{search.go,credits.go,ai.go,drafts.go}`, `internal/auth/prm.go`, `test/e2e/e2e_test.go` |
| billing-service | `migrations/0009_ai_quotes.{up,down}.sql`, `internal/entity/quote.go`, `internal/repository/quote_repo.go`, `internal/usecase/quote_usecase.go`, `internal/usecase/receipt.go`, `internal/handler/quote_handler.go`, sweep in `internal/usecase/sweep_usecase.go` |
| job-service | `migrations/0024_job_source_generation.{up,down}.sql`, `internal/usecase/draft_from_generation.go`, `internal/handler/draft_from_generation.go` |
| asset-service (C) | `migrations/0017_asset_draft_without_file.{up,down}.sql`, `internal/usecase/draft_from_generation.go`, `internal/usecase/upload_session.go`, handler routes |
| ai-service (C) | `app/assist/schema.py` (`AssetDraftOut`), `app/assist/prompts.py`, `app/assist/tests/test_asset_draft_fill.py`; billing `migrations/0010_asset_draft_fill.{up,down}.sql` |
| web | `apps/web/app/connect/authorize/page.tsx`, `apps/web/app/ai/confirm/[id]/page.tsx`, `apps/web/app/components/workspace/ConnectedAppsPanel.tsx`, `apps/web/lib/oauthConsent.ts`, `apps/web/lib/aiQuotes.ts`, Playwright specs |
| infra/docs | `docker-compose.yml` (mcp-server), `infrastructure/docker/caddy/Caddyfile`, `.dockerignore`, `docs/decisions/060-mcp-server.md`, `docs/runbooks/mcp-connect.md`, CLAUDE.md/AGENTS.md, HANDOVERs |

---

## Phase A: Connect and search

### Task A0: Dependency gate and ADR skeleton

**Files:** Create `docs/decisions/060-mcp-server.md` (Status: Proposed; decisions Q1–Q7 from spec §2, dependency table from §4). Modify `services/user-service/go.mod`, `.dockerignore`.

- [ ] **Step 1:** In user-service: `go get github.com/zitadel/oidc/v3@v3.52.0`, set `go 1.26.0`, `go mod tidy`. Check that `go.mod` has no `toolchain` line.
- [ ] **Step 2:** Run `docker pull golang:1.26-alpine`, then in the container `go mod verify && go run golang.org/x/vuln/cmd/govulncheck@latest ./...` for user-service. Expected: `All modules verified.` and `No vulnerabilities found.` If govulncheck reports anything, stop and report it to the owner.
- [ ] **Step 3:** Record in ADR-060 §Dependencies: versions, licenses, govulncheck output date, and the linked module list from `go version -m` on the built binary.
- [ ] **Step 4:** Commit `chore(user-service): pin zitadel/oidc v3.52.0 (ADR-060)`.

### Task A1: Gateway streaming spike (Streamable HTTP through the proxy)

**Files:** Create `services/api-gateway/internal/proxy/sse_test.go`. Modify `internal/proxy/proxy.go` only if the spike fails.

- [ ] **Step 1:** Write the test `TestProxy_SSEUpstream_EventsArriveBeforeStreamEnds`. An upstream `httptest` server answers POST with `Content-Type: text/event-stream` and writes `event: a`, waits 500 ms, then writes `event: b`. Assert that the client sees `a` in less than 300 ms.
- [ ] **Step 2:** Run `bash scripts/go-test.sh api-gateway -run SSE ./internal/proxy/`.
- [ ] **Step 3:** If it fails (buffered), add `streamProxy(url string) fiber.Handler` next to `wsProxy`, using fasthttp `StreamResponseBody` and flushing per write. Then rerun until it passes. Record the outcome in ADR-060.
- [ ] **Step 4:** Commit `test(api-gateway): prove SSE streams through the proxy` (or `feat(...)` when `streamProxy` was needed).

### Task A2: OAuth schema, entities, repository

**Files:** Create `services/user-service/migrations/0023_oauth.{up,down}.sql`, `internal/entity/oauth.go`, `internal/repository/oauth_repo.go`, `internal/repository/oauth_repo_test.go`.

**Interfaces — Produces:**
- Entities: `OAuthClient{ID, ClientID, Kind("dcr"|"cimd"), Name, RedirectURIs []string, Metadata json.RawMessage, FetchedAt, TTL, RegisteredIPHash []byte, CreatedAt}`, `OAuthAuthRequest{ID, ClientID, RedirectURI, Scopes, State, Nonce, CodeChallenge, AccountID *uuid.UUID, ApprovedScopes, Done bool, CodeHash []byte, AuthTime, ExpiresAt}`, `OAuthGrant{ID, AccountID, ClientID, Scopes, CreatedAt, LastUsedAt, RevokedAt}`, `OAuthRefreshToken{ID, FamilyID, GrantID, TokenHash, ParentID, Status, FamilyExpiresAt, CreatedAt, UsedAt}`.
- `repository.OAuthRepo` methods taking `*Tx` where they are used inside a transaction: `UpsertClient`, `ClientByClientID`, `InsertAuthRequest`, `AuthRequest`, `SetAuthRequestCode`, `AuthRequestByCodeHash`, `DeleteAuthRequest`, `ApproveAuthRequest(tx, id, account, scopes)`, `UpsertGrant(tx,…)`, `InsertRefresh(tx,…)`, `RefreshByHashForUpdate(tx, hash)`, `MarkRotated(tx, id, at)`, `RevokeFamily(tx, familyID)`, `RevokeGrant(tx, grantID, account)`, `GrantsByAccount`, `DeleteUnusedDCRClients(olderThan)`.

- [ ] **Step 1:** Write the migration with the tables and indexes from spec §6.5, plus `oauth_clients` (UNIQUE `client_id`) and `oauth_auth_requests` (index `expires_at`, UNIQUE `code_hash`). Every FK gets an index. The down migration drops them all.
- [ ] **Step 2:** Write the repo integration tests `TestOAuthRepo_RefreshByHashForUpdate_SecondTxBlocksUntilFirstCommits` and `TestOAuthRepo_RevokeFamily_AllRowsRevoked`. Run `bash scripts/go-test.sh user-service -run OAuthRepo ./internal/repository/`. Expected: FAIL (missing).
- [ ] **Step 3:** Implement the repo with parameterized SQL in the style of existing repos. Run the tests again. Expected: PASS.
- [ ] **Step 4:** Commit `feat(user-service): oauth tables and repository (ADR-060)`.

### Task A3: Client resolution, DCR and CIMD

**Files:** Create `internal/oauthsrv/client.go`, `dcr.go`, `cimd.go` and their `_test.go` files.

**Interfaces:**
- Consumes: A2 repo.
- Produces:
  - `type Client struct{…}` implementing `op.Client` and `op.HasRedirectGlobs`. `ApplicationType()` is `native` when all redirect URIs are loopback, otherwise `web`. `AuthMethod()` is `oidc.AuthMethodNone`. `IsScopeAllowed` allows the four scopes. `AccessTokenType()` is `op.AccessTokenTypeJWT`. `LoginURL(id)` returns `WEB_BASE_URL + "/connect/authorize?id=" + id`.
  - `func ValidateRedirectURI(u string) error`.
  - `func (r *Registrar) Register(ctx, req RegisterRequest, ip string) (*RegisterResponse, error)`.
  - `type CIMDResolver struct{ Dial func(ctx, network, addr string) (net.Conn, error); LookupIP func(ctx, host string) ([]net.IP, error); Now func() time.Time }` with `func (r *CIMDResolver) Resolve(ctx, clientID string) (*Client, error)`.
  - `func IsCIMDClientID(id string) bool`.
  - `func disallowedIP(ip net.IP) bool`.

- [ ] **Step 1:** Write the table tests:
  - `TestValidateRedirectURI_Cases`: accepts `https://claude.ai/api/mcp/auth_callback`, `https://chatgpt.com/connector/oauth/abc`, `http://127.0.0.1:53111/callback` and `http://localhost/callback`. Refuses `myapp://cb`, `https://*.x.com/cb`, `https://a.com/cb#f`, `https://u:p@a.com/cb` and `http://example.com/cb`.
  - `TestRegister_Rules`: one case per spec §6.3 rule. Also `TestRegister_RateLimit_11thInHour_429`.
  - `TestCIMD_*`: `PrivateIP_Refused` (10.0.0.1, 172.17.0.1, 192.168.1.1, 100.64.0.1, 169.254.169.254, fd00::1, ::ffff:127.0.0.1); `RebindBetweenLookupAndDial_Refused`; `Redirect_Refused`; `Timeout_Refused`; `BodyOver64KiB_Refused`; `WrongContentType_Refused`; `ClientIDMismatchTrailingSlash_Refused`; `CacheControlClamped_5mTo24h`; `FetchFailsWithinStaleWindow_UsesCache`; `FetchFailsPastStaleWindow_InvalidClient`; `TwentyConcurrentLookups_OneFetch`; `JWKSIgnored_AuthMethodPrivateKeyJWT_Refused`.
- [ ] **Step 2:** Run `bash scripts/go-test.sh user-service ./internal/oauthsrv/`. Expected: FAIL.
- [ ] **Step 3:** Implement. CIMD fetch uses an `http.Client` with `CheckRedirect` returning an error, a `Transport.DialContext` that resolves, filters with `disallowedIP` and dials the checked IP, `TLSHandshakeTimeout` 3 s, total timeout 5 s and `io.LimitReader(64<<10+1)`. Deduplicate in-flight fetches with a mutex-guarded `map[string]*call`. The DCR rate limit counts per IP hash in Redis (`oauth:dcr:<hash>`, 1 h TTL), using the existing `redisx`.
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(user-service): oauth clients via DCR and CIMD with SSRF guard (ADR-060)`.

### Task A4: Provider storage, tokens, rotation and reuse detection

**Files:** Create `internal/oauthsrv/storage.go`, `provider.go`, `resource.go`, `discovery.go` and their tests. Modify `packages/go-auth/goauth.go` (add `Scope string \`json:"scope,omitempty"\``, `ClientID string \`json:"client_id,omitempty"\``), `internal/token/token.go` (export a `SigningKey()` returning key + kid for op).

**Interfaces:**
- Consumes: A2, A3, `token.Service`.
- Produces: `func NewProvider(cfg ProviderConfig, st *Storage) (http.Handler, error)`; `ProviderConfig{Issuer, ResourceURL, WebBaseURL string}`; `Storage` implementing `op.Storage`; `func (s *Storage) CompleteAuthRequest(ctx, tx, id string, account uuid.UUID, scopes []string) error` (used by A5).

- [ ] **Step 1:** Write the integration tests against the real `op` handler with `httptest`. Each test runs a full code flow with a test client.
  - `TestAuthorize_PKCEPlain_InvalidRequest`
  - `TestAuthorize_NoChallenge_InvalidRequest`
  - `TestAuthorize_ResourceMismatch_InvalidTarget`
  - `TestToken_CodeUsedTwice_InvalidGrant`
  - `TestToken_AccessTokenClaims_AudProvaMCPScopeNoAdmin`: an account with role `ADMIN` and permissions gets `aud=["prova-mcp"]`, `scope` = the approved subset, no `permissions`, `roles` without `ADMIN`, `exp - iat = 900`, and it verifies with `goauth.NewVerifier(Audience:"prova-mcp")`.
  - `TestRefresh_Rotation_ParentRotatedChildActive`
  - `TestRefresh_ReuseRotatedToken_FamilyRevokedAndAudited`
  - `TestRefresh_TenConcurrent_OneSuccessFamilyRevoked`
  - `TestRefresh_RetryAfterLostResponse_FamilyRevokedAndClientGetsInvalidGrant`
  - `TestRefresh_PastFamilyExpiry_InvalidGrant`
  - `TestRefresh_RotationKeepsFamilyExpiry`
  - `TestRefresh_BannedAccount_InvalidGrant`
  - `TestRevoke_RefreshToken_FamilyRevoked`
  - `TestDiscovery_RFC8414_S256OnlyNoneAuthCIMDSupported`
- [ ] **Step 2:** Run `bash scripts/go-test.sh user-service ./internal/oauthsrv/`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `CreateAuthRequest` refuses anything but `CodeChallengeMethod == S256` with a non-empty challenge.
  - `GetAudience()` returns `["prova-mcp"]`.
  - `GetPrivateClaimsFromRequest` adds `account_id`, `username`, `tv`, `wallet`, `client_id`, `scope` and the filtered `roles`.
  - `CreateAccessAndRefreshTokens` and `TokenRequestByRefreshToken` follow spec §6.5 in one `InTx`. Reuse calls `RevokeFamily` and writes the audit event `oauth.refresh_reuse` through the existing audit writer.
  - `resource.go` wraps `/oauth/authorize` and `/oauth/token`: a `resource` other than `ResourceURL` returns RFC 8707 `invalid_target`.
  - `discovery.go` serves `op.CreateDiscoveryConfig` + `client_id_metadata_document_supported: true` at `/.well-known/oauth-authorization-server`.
- [ ] **Step 4:** Rerun. Expected: PASS. Also run `bash scripts/go-test.sh user-service ./...` (no regressions) and `go test ./...` for `packages/go-auth`.
- [ ] **Step 5:** Commit `feat(user-service): oauth provider with refresh rotation and reuse detection (ADR-060)`.

### Task A5: Consent and connected-apps API, mount, sweep

**Files:** Create `internal/usecase/oauth_consent.go` (+`_test`), `internal/handler/oauth_consent_handler.go` (+`_test`). Modify `main.go` (mount the provider through `adaptor.HTTPHandler` at `/oauth/*` and `/.well-known/oauth-authorization-server`; add `DeleteUnusedDCRClients(30d)` to the existing sweep loop).

**Interfaces — Produces:**
- `GET /api/v1/oauth/consent/:id` → `{client_name, verified_host|null, redirect_host, scopes[], expires_at, mfa_required}`.
- `POST /api/v1/oauth/consent/:id {decision, scopes[], mfa_code?}` → `{redirect_url}`.
- `GET /api/v1/me/connected-apps` → `[{grant_id, client_name, verified_host, scopes, created_at, last_used_at}]`.
- `DELETE /api/v1/me/connected-apps/:grant_id` → 200.

- [ ] **Step 1:** Write the usecase tests:
  - `TestConsent_Approve_SubsetOfRequested_GrantUpserted`
  - `TestConsent_ApproveNoScopes_Validation`
  - `TestConsent_ScopeNotRequested_Validation`
  - `TestConsent_Expired_NotFound`
  - `TestConsent_AlreadyDone_Conflict`
  - `TestConsent_MFAEnabledNoCode_StepUpRequired`
  - `TestConsent_MFAWrongCode_MFAErrorAndAttemptCounted`
  - `TestConsent_Deny_RedirectAccessDenied`
  - `TestConsent_BannedAccount_Forbidden`
  - `TestConnectedApps_Revoke_GrantAndFamiliesRevoked`
  - `TestConnectedApps_RevokeOthersGrant_NotFound`
  
  Write the handler test `TestConsentHandler_MCPToken_401` (an `aud=prova-mcp` token is refused on all four routes).
- [ ] **Step 2:** Run `bash scripts/go-test.sh user-service ./internal/usecase/ ./internal/handler/ -run 'Consent|ConnectedApps'`. Expected: FAIL.
- [ ] **Step 3:** Implement. Approve runs one `InTx`: `ApproveAuthRequest` + `UpsertGrant` + `CompleteAuthRequest`. MFA uses `AuthUsecase.stepUp`. Deny builds `redirect_uri?error=access_denied&state=…`.
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(user-service): oauth consent and connected apps (ADR-060)`.

### Task A6: Gateway MCP auth, allowlist and guard test

**Files:** Create `services/api-gateway/internal/middleware/mcp.go` (+`_test`), `internal/proxy/mcp_guard_test.go`. Modify `internal/proxy/proxy.go`, `internal/middleware/jwt.go` (return the MCP verifier too), `packages/go-auth/internal_hmac.go` + `middleware.go` (sign and forward `X-User-Client` from `ClientID`; `InternalAuth` verifies it).

**Interfaces — Produces:** `func MCPAuth(scope string) fiber.Handler`, `func WebOrMCP(web fiber.Handler, scope string) fiber.Handler`, on `proxy.Config` as `cfg.MCP(scope)` and `cfg.WebOrMCP(cfg.RequireAuth|cfg.OptionalAuth, scope)`. `goauth.HeaderUserClient = "X-User-Client"`.

- [ ] **Step 1:** Write the tests:
  - `TestMCPAuth_NoToken_401WithResourceMetadata` (exact `WWW-Authenticate` value from spec §7)
  - `TestMCPAuth_WebToken_401`
  - `TestMCPAuth_MissingScope_403InsufficientScope`
  - `TestMCPAuth_AlgNone_401`
  - `TestWebOrMCP_WebTokenUsesWebVerifier`
  - `TestWebOrMCP_ForgedAudInPayload_SignatureStillChecked`
  - `TestInternalAuth_ClientHeaderTampered_401`
  
  Write `TestRouteGuard_MCPTokenAllScopes_OnlyAllowlistReachable`. It builds the real route table with fake upstreams, walks `app.Stack()`, and for each route not in the spec §7 table expects 401/403. Allowlisted routes expect the upstream to be hit.
- [ ] **Step 2:** Run `bash scripts/go-test.sh api-gateway ./...`. Expected: FAIL.
- [ ] **Step 3:** Implement and register the allowlisted routes from spec §7 with their limits, placed **before** the existing wildcards. Add the public OAuth routes (`/oauth/*`, `/.well-known/oauth-authorization-server` → user, per-IP limits from spec §6.1), `/mcp` and `/.well-known/oauth-protected-resource*` → mcp-server (300/min per IP, streaming per Task A1).
- [ ] **Step 4:** Rerun the gateway tests and `bash scripts/go-test.sh user-service ./...` (InternalAuth change). Expected: PASS.
- [ ] **Step 5:** Commit `feat(api-gateway): mcp token audience, scopes and allowlist (ADR-060)`.

### Task A7: mcp-server skeleton with search, profile, credit and extract tools

**Files:** Create `services/mcp-server/` (`go.mod` pinning go-sdk v1.8.0 + go-auth replace like other services, `main.go`, `Dockerfile`, `internal/auth/prm.go`, `internal/gateway/client.go`, `internal/tools/search.go`, `credits.go`, `extract.go` + tests). Modify `docker-compose.yml` (service `mcp-server`, profile core, `mem_limit` 64m), `.dockerignore`, `infrastructure/docker/caddy/Caddyfile` (`/mcp`, `/oauth/*`, `/.well-known/oauth-*` → api-gateway; `/connect/*`, `/ai/confirm/*` → web), `Makefile` lint/test lists.

**Interfaces — Produces:**
- `gateway.Client{BaseURL string; HTTP *http.Client}` with `func (c *Client) Do(ctx, token, method, path string, body any, out any) error`. It unwraps the envelope and returns `*gateway.Error{Status int; Code, Message string}`.
- `tools.Register(server *mcp.Server, gw *gateway.Client)`.
- Token from the request context via `auth.TokenFromContext(ctx) string`.

- [ ] **Step 1:** Write the tests:
  - `TestPRM_Document_ExactFields` (spec §10 JSON)
  - `TestMCP_NoToken_401WWWAuthenticate`
  - `TestMCP_WebToken_401`
  - `TestSearchFreelancers_MapsToMatchingMatch` (fake gateway asserts body `{title, description, required_skills, experience_level, top_k}` and the bearer is forwarded unchanged)
  - `TestSearchJobs_UseMySkills_ReadsProfileThenFilters`
  - `TestTools_GatewayError402_ReadableToolError`
  - `TestTools_UnknownArgumentField_Rejected`
  - `TestLogs_NoTokenOrInput` (capture `slog` output, assert no bearer substring and no input text)
- [ ] **Step 2:** Run `bash scripts/go-test.sh mcp-server ./...`. Expected: FAIL.
- [ ] **Step 3:** Implement with go-sdk `mcp.NewServer` + `mcp.NewStreamableHTTPHandler`, wrapped in an `http.Handler` that verifies the token offline (`goauth.NewVerifier{Audience:"prova-mcp"}`) and stores it in the context. Tools: `search_freelancers`, `search_jobs`, `get_job`, `get_freelancer`, `get_credit_balance`, `list_credit_transactions`, `extract_document_text`, with annotations as in spec §10. Input structs use `additionalProperties: false` (the go-sdk schema from struct tags + `jsonschema` `AdditionalProperties` false).
- [ ] **Step 4:** Rerun. Expected: PASS. Then `docker compose up -d --build mcp-server api-gateway user-service` and `curl -i http://localhost:8080/mcp`. Expected: `401` with `WWW-Authenticate: Bearer resource_metadata=...`.
- [ ] **Step 5:** Commit `feat(mcp-server): new service with search and credit tools (ADR-060)`.

### Task A8: Web consent page and connected apps

**Files:** Create `apps/web/app/connect/authorize/page.tsx`, `apps/web/lib/oauthConsent.ts` (+`.test.ts`), `apps/web/app/components/workspace/ConnectedAppsPanel.tsx` (+test), and a Playwright spec `apps/web/e2e/connect.spec.ts`. Modify the settings screen in `DashboardView.tsx` to render `ConnectedAppsPanel`. Before writing UI, invoke `frontend-design` + `impeccable`, following `apps/web/DESIGN.md` (owner rule).

- [ ] **Step 1:** Write the Vitest tests:
  - `oauthConsent`: `buildApproveBody` drops unticked scopes and refuses an empty set.
  - `ConnectedAppsPanel`: shows "chưa xác minh" for DCR; "Ngắt kết nối" calls DELETE and removes the row.
  
  Write the Playwright cases: `consent untick credits then approve redirects with code`, `consent deny redirects access_denied`, `consent with MFA asks for code`, `signed-out user goes through login and returns`.
- [ ] **Step 2:** Run `npm --prefix apps/web run test -- oauthConsent ConnectedApps`. Expected: FAIL.
- [ ] **Step 3:** Implement. Consent copy (vi/en) uses the scope texts from spec §6.2. A signed-out visitor goes to the existing login with `returnTo` set to this URL.
- [ ] **Step 4:** Rerun Vitest. Expected: PASS. Then run Playwright against `make up`.
- [ ] **Step 5:** Commit `feat(web): oauth consent page and connected apps (ADR-060)`.

### Task A9: Phase A check (STOP for owner approval)

- [ ] **Step 1:** Local: MCP Inspector (`npx @modelcontextprotocol/inspector`) connects through DCR to `http://localhost:8080/mcp`, consent works, and `search_jobs` returns jobs.
- [ ] **Step 2:** Local: `claude mcp add --transport http prova http://localhost:8080/mcp` runs the CIMD flow, then `search_freelancers` works. Refresh after 15 min. Revoke in connected apps → the next call gets 401.
- [ ] **Step 3:** Run `graphify update .`, update ADR-060 §Verification, and report to the owner. **Stop.**

---

## Phase B: Credits, AI and job drafts

### Task B1: Quotes in billing

**Files:** Create `services/billing-service/migrations/0009_ai_quotes.{up,down}.sql`, `internal/entity/quote.go`, `internal/repository/quote_repo.go`, `internal/usecase/quote_usecase.go` (+`_integration_test.go`), `internal/handler/quote_handler.go`. Modify `internal/handler/handler.go` (routes), `internal/usecase/sweep_usecase.go`.

**Interfaces — Produces:**
- `QuoteUsecase` methods:
  - `Create(ctx, acct uuid.UUID, clientID string, in QuoteInput{Action, Input, Lang}) (*entity.Quote, balance int, err)`
  - `Get(ctx, acct, id)`
  - `Confirm(ctx, acct, id uuid.UUID, channel string) (*entity.Quote, error)`
  - `Cancel(ctx, acct, id)`
  - `Run(ctx, acct, id uuid.UUID) (*entity.Generation, error)`
  - `ExpireAndPurge(ctx, now) (int, error)`
- Errors: `ErrQuoteNotConfirmable`, `ErrQuoteExpired`, `ErrActionNotAllowed`.
- `entity.Quote` fields as in spec §8.1.
- Routes:
  - `POST /billing/ai/quotes` and `POST /billing/ai/quotes/:id/run` (MCP)
  - `GET /billing/ai/quotes/:id` (web or MCP)
  - `POST /billing/ai/quotes/:id/confirm` and `POST /billing/ai/quotes/:id/cancel` (web)
  - `POST /billing/ai/quotes/:id/confirm-elicited` (Task B2)

- [ ] **Step 1:** Write the integration tests:
  - `TestQuote_Create_NoCreditMoved`
  - `TestQuote_InvalidInputs_ValidationError` (table: empty input, input over the action limit, `lang="fr"`, action `job_brief_optimize`, unknown action → each a validation error, none a 500)
  - `TestQuote_ConfirmTwice_SecondNotConfirmable`
  - `TestQuote_ConfirmExpired_NotConfirmable`
  - `TestQuote_ConfirmOtherAccount_NotFound`
  - `TestQuote_RunUnconfirmed_NotConfirmable`
  - `TestQuote_RunUsesStoredInput_InputHashEqualsQuote`
  - `TestQuote_TenConcurrentRuns_OneGenerationOneHold`
  - `TestQuote_RunAfterConsumed_SameGeneration`
  - `TestQuote_RunPastConfirmWindow_Expired`
  - `TestQuote_PriceChanged_CostChangedAndExpired`
  - `TestQuote_Insufficient_402QuoteStaysConfirmed`
  - `TestQuote_Sweep_ExpiresAndPurgesInputAfter24h`
- [ ] **Step 2:** Run `bash scripts/go-test.sh billing-service -run Quote ./internal/usecase/`. Expected: FAIL.
- [ ] **Step 3:** Implement. `Run` locks the quote `FOR UPDATE` in its own transaction, calls the existing `CreditUsecase.Generate` logic with `IdempotencyKey "quote:"+id`, and marks the quote `consumed`. Refactor `Generate`'s inner closure into `generateTx(ctx, tx, acct, in)` so it runs inside the quote's transaction (one transaction, no behaviour change; existing credit tests must stay green). Read `X-User-Client` through `goauth.InternalAuth`.
- [ ] **Step 4:** Rerun plus `bash scripts/go-test.sh billing-service ./...`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(billing-service): ai quotes with confirmation and run (ADR-060)`.

### Task B2: Elicitation confirmation signature

**Files:** Modify `quote_handler.go` and `quote_usecase.go`. Create `internal/usecase/mcp_confirm.go` (+test). Add env `MCP_CONFIRM_SECRET` to billing and mcp-server in `docker-compose.yml` (dev default refused in production, like `INTERNAL_HMAC_SECRET`).

**Interfaces — Produces:** `func SignConfirmation(secret []byte, quoteID, accountID uuid.UUID, ts time.Time) string` and `func VerifyConfirmation(secret []byte, header string, quoteID, accountID uuid.UUID, now time.Time) error`, in `packages/go-auth/mcp_confirm.go` so mcp-server and billing share one implementation. Header format: `<unix>.<hex hmac>`.

- [ ] **Step 1:** Write the tests:
  - `TestVerifyConfirmation_Valid_OK`
  - `TestVerifyConfirmation_Older60s_Expired`
  - `TestVerifyConfirmation_OtherQuote_Invalid`
  - `TestVerifyConfirmation_OtherAccount_Invalid`
  - `TestVerifyConfirmation_Malformed_Invalid`
  - `TestConfirmElicited_NoHeader_403`
  - `TestConfirmElicited_Valid_ChannelElicitation`
- [ ] **Step 2:** Run the tests (go-auth and billing). Expected: FAIL.
- [ ] **Step 3:** Implement with constant-time compare (`hmac.Equal`).
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(billing-service): elicitation confirmations signed by mcp-server (ADR-060)`.

### Task B3: Web confirm page

**Files:** Create `apps/web/app/ai/confirm/[id]/page.tsx`, `apps/web/lib/aiQuotes.ts` (+test), `apps/web/e2e/ai-confirm.spec.ts`. Use the design skills as in A8.

- [ ] **Step 1:** Write the Vitest test `aiQuotes.balanceAfter(cost, balance)`. Write the Playwright cases: `confirm page confirm`, `confirm page cancel`, `confirm page expired shows expired`, `confirm page other account shows not-found hint` (the text names the signed-in username and asks to sign in with the account used in the AI app).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement per spec §8.2 (action name, cost, balance after, client name, input preview of 2,000 chars + toggle, countdown, buttons "Xác nhận dùng N Credit" / "Huỷ").
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): AI cost confirmation page for MCP quotes (ADR-060)`.

### Task B4: Generation receipts

**Files:** Create `packages/go-auth/receipt.go` (+`_test`), `services/billing-service/internal/usecase/receipt.go` (+test). Modify billing `aiGeneration` handler (adds `receipt`), billing config (`GEN_RECEIPT_SIGNING_KEY`, `GEN_RECEIPT_KID`), `docker-compose.yml` (dev keys generated by `scripts/gen-receipt-key.sh`, which writes to the gitignored `.env`).

**Interfaces — Produces:**
- `goauth.ReceiptClaims{SV int; Act, St, OH string; jwt.RegisteredClaims}`.
- `func SignReceipt(priv ed25519.PrivateKey, kid string, c ReceiptClaims) (string, error)`.
- `type ReceiptVerifier struct{Keys map[string]ed25519.PublicKey; Audience string; Now func() time.Time}`.
- `func (v *ReceiptVerifier) Verify(raw, output string, accountID uuid.UUID, action string) (*ReceiptClaims, error)`.
- `func ParseReceiptPublicKeys(jsonEnv string) (map[string]ed25519.PublicKey, error)`.
- `func OutputHash(output string) string` (lowercase hex SHA-256 of the UTF-8 bytes).
- Errors: `ErrReceiptInvalid`, `ErrReceiptExpired`, `ErrReceiptWrongAction`, `ErrReceiptWrongAccount`, `ErrReceiptOutputMismatch`.

- [ ] **Step 1:** Write the tests, one per spec §9.2 step:
  - `TestVerifyReceipt_AlgNone_Invalid`
  - `_HS256WithPublicKeyAsSecret_Invalid`
  - `_RS256_Invalid`
  - `_UnknownKid_Invalid`
  - `_WrongAud_Invalid`
  - `_SV2_Invalid`
  - `_Expired_Expired`
  - `_FutureIat_Invalid`
  - `_StatusFailed_Invalid`
  - `_WrongAction_WrongAction`
  - `_OtherAccount_WrongAccount`
  - `_OneByteChanged_OutputMismatch`
  - `_TrailingNewlineAdded_OutputHashMismatch`
  - `_VietnameseOutputRoundTrip_OK`
  - `_RotationOldAndNewKid_BothVerify`
  
  Billing tests: `TestGeneration_Succeeded_JobImport_HasReceipt`, `TestGeneration_SuggestSkills_NoReceipt`, `TestGeneration_Failed_NoReceipt`, `TestGeneration_Purged_NoReceipt`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with `jwt.NewWithClaims(jwt.SigningMethodEdDSA, …)`. Verify with `jwt.WithValidMethods([]string{"EdDSA"})`, `jwt.WithAudience`, `jwt.WithIssuer`, `jwt.WithLeeway(60*time.Second)` and an explicit `typ` header check. `exp = finished_at + OutputTTL`.
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(go-auth,billing-service): signed generation receipts (ADR-060)`.

### Task B5: Job draft from generation

**Files:** Create `services/job-service/migrations/0024_job_source_generation.{up,down}.sql` (column `source_generation_id UUID NULL` + `CREATE UNIQUE INDEX uq_jobs_source_generation ON jobs(source_generation_id) WHERE source_generation_id IS NOT NULL`), `internal/usecase/draft_from_generation.go` (+`_test`, +integration test), `internal/handler/draft_from_generation.go`. Modify `handler.go` (route `POST /api/v1/me/jobs/drafts/from-generation`), config (`GEN_RECEIPT_PUBLIC_KEYS`, `WEB_BASE_URL`).

**Interfaces:**
- Consumes: B4 `ReceiptVerifier`.
- Produces: `func (u *JobUsecase) CreateDraftFromGeneration(ctx, v Viewer, receipt, output string) (*DraftResult{DraftID uuid.UUID; Status, URL string}, error)`; `ErrDraftAlreadyExists{Existing DraftResult}`.

- [ ] **Step 1:** Write the tests:
  - `TestDraftFromGeneration_Valid_DraftWithSourceGeneration`
  - `TestDraftFromGeneration_UnclearBudgetLevelType_StayEmpty`
  - `TestDraftFromGeneration_ExtraOutputFields_Ignored`
  - `TestDraftFromGeneration_InvalidJSONOutput_400`
  - `TestDraftFromGeneration_SameGenerationTwice_409WithFirstID`
  - `TestDraftFromGeneration_TenConcurrent_OneDraft`
  - `TestDraftFromGeneration_SoftDeleted_409StatusDeleted`
  - `TestDraftFromGeneration_ReceiptOtherAccount_403`
  - `TestDraftFromGeneration_ReceiptExpired_410`
  - `TestDraftFromGeneration_URL_OpensWizardEditMode`
  
  The URL is `WEB_BASE_URL + "/workspace?screen=post-job&job=" + id`. Before writing the test, check this against how `DashboardView.tsx` opens a job for editing; if it differs, use the existing form.
- [ ] **Step 2:** Run `bash scripts/go-test.sh job-service -run DraftFromGeneration ./...`. Expected: FAIL.
- [ ] **Step 3:** Implement. Map `ImportOut` (spec §9.3 step 2) to `JobInput`, then create the draft inside one transaction through the existing `CreateDraft` validation, setting `source_generation_id`. A unique violation looks up the existing draft.
- [ ] **Step 4:** Rerun plus `bash scripts/go-test.sh job-service ./...`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(job-service): job draft from a signed Prova AI generation (ADR-060)`.

### Task B6: AI and draft tools with elicitation

**Files:** Create `services/mcp-server/internal/tools/ai.go`, `drafts.go` (+tests). Modify `main.go` (env `MCP_CONFIRM_SECRET`).

- [ ] **Step 1:** Write the tests:
  - `TestQuoteTool_ElicitationAccept_ConfirmedViaSignedCall`
  - `TestQuoteTool_ElicitationDecline_Cancelled`
  - `TestQuoteTool_ElicitationCancel_PendingWithConfirmURL`
  - `TestQuoteTool_ClientWithoutElicitation_PendingWithConfirmURL`
  - `TestQuoteTool_ArgumentConfirmedTrue_Rejected` (unknown field)
  - `TestRunTool_Pending_ExplainsConfirmURL`
  - `TestGetGenerationTool_HidesReceipt`
  - `TestCreateJobDraftTool_FetchesGenerationItself_PostsReceiptAndOutput`
  - `TestCreateJobDraftTool_409_ReturnsExistingDraft`
  
  Use go-sdk in-memory transports with a test client that declares or omits `elicitation`.
- [ ] **Step 2:** Run `bash scripts/go-test.sh mcp-server ./...`. Expected: FAIL.
- [ ] **Step 3:** Implement `quote_ai_generation`, `get_quote`, `run_ai_generation`, `get_ai_generation`, `create_job_draft`. The elicitation message uses the spec §8.3 copy. Tool descriptions state the confirmation and web-review rules.
- [ ] **Step 4:** Rerun. Expected: PASS.
- [ ] **Step 5:** Commit `feat(mcp-server): AI quote, run and job draft tools (ADR-060)`.

### Task B7: End-to-end script and Phase B check (STOP)

**Files:** Create `services/mcp-server/test/e2e/e2e_test.go` (build tag `e2e`).

- [ ] **Step 1:** Write `TestE2E_FullFlow`. It uses a go-sdk client against `make up`, with ai-service stubbed through the existing test hook used by `e2e_billing.py`:
  1. DCR.
  2. Authorize, with consent through the API using a seeded web token.
  3. Token.
  4. `search_jobs`.
  5. `quote_ai_generation(job_import)`, confirmed with `POST …/confirm` using the web token.
  6. `run_ai_generation`, then poll `get_ai_generation`.
  7. `create_job_draft` returns 201, a second call returns 409.
  8. Refresh.
  9. Replay the old refresh token: `invalid_grant`, and the new token now fails too.
  10. Revoke in connected apps, then a call returns 401.
- [ ] **Step 2:** Run `go test -tags e2e ./test/e2e/` in the container on the compose network. Expected: PASS.
- [ ] **Step 3:** Run `graphify update .`, update ADR-060 §Verification, and report to the owner. **Stop.**

---

## Phase C: Asset drafts

### Task C1: `asset_draft_fill` action

**Files:** Create billing `migrations/0010_asset_draft_fill.{up,down}.sql` (50 Credits, enabled). Modify ai-service `app/assist/schema.py` (`AssetDraftOut` per spec §9.4 with enums read from asset-service categories/types and ADR-050 tiers), `prompts.py`, `consumer.py` (dispatch). Create `app/assist/tests/test_asset_draft_fill.py`.

- [ ] **Step 1:** Write the pytest cases:
  - `test_asset_draft_price_inferred_becomes_unclear`
  - `test_asset_draft_license_inferred_becomes_unclear`
  - `test_asset_draft_clamps_title_and_tags`
  - `test_asset_draft_bad_category_invalid_output`
  - `test_asset_draft_no_price_adds_baseline_reference`
  
  Before writing the enums, read asset-service's category/type list and limits from `services/asset-service/HANDOVER.md` §4.
- [ ] **Step 2:** Run `pytest services/ai-service/app/assist/tests/test_asset_draft_fill.py -v`. Expected: FAIL.
- [ ] **Step 3:** Implement, following `ImportOut` and `enforce_evidence` from ADR-059.
- [ ] **Step 4:** Rerun plus the full ai-service pytest. Expected: PASS.
- [ ] **Step 5:** Commit `feat(ai-service,billing-service): asset_draft_fill action (ADR-060)`.

### Task C2: File-less asset draft and upload session (Module 03)

**Files:** Read `services/asset-service/HANDOVER.md` first. Create `migrations/0017_asset_draft_without_file.{up,down}.sql` (`source_generation_id` + partial unique index; file columns nullable only if they are `NOT NULL` today; the down migration fails if rows rely on nulls), `internal/usecase/draft_from_generation.go`, `internal/usecase/upload_session.go` (+tests). Modify handler routes (`POST /api/v1/me/assets/drafts/from-generation`, `POST /api/v1/assets/:id/upload-session`), web asset upload screen (start the upload session when the draft has no file), and `HANDOVER.md` §3/§6.

- [ ] **Step 1:** Write the tests:
  - `TestAssetDraftFromGeneration_Valid_DraftNoUploadSession`
  - `_NoWallet_WalletRequired`
  - `_SameGenerationTwice_409`
  - `_TenConcurrent_OneDraft`
  - `TestUploadSession_DraftWithoutFile_PlanReturned`
  - `TestUploadSession_NotOwner_403`
  - `TestUploadSession_NotDraft_409`
  - `TestUploadSession_AlreadyHasSession_409`
  - `TestAbandonSweep_FilelessDraft_SameRulesAsBefore`
  - `TestUploadComplete_FilelessDraftWithoutSession_409`
- [ ] **Step 2:** Run `bash scripts/go-test.sh asset-service ./...`. Expected: FAIL.
- [ ] **Step 3:** Implement. Extract the plan-building part of `UploadUsecase.CreateDraft` into `openUploadSession(ctx, tx, asset, file)` used by both paths, so there is no duplicated code. Do not change the state machine.
- [ ] **Step 4:** Rerun plus asset E2E `python services/asset-service/test/e2e/e2e_*.py` for upload and register. Expected: PASS.
- [ ] **Step 5:** Commit `feat(asset-service): asset draft from generation, upload session later (ADR-060)`.

### Task C3: `create_asset_draft` tool and Phase C check (STOP)

- [ ] **Step 1:** Write the test `TestCreateAssetDraftTool_ShowsSuggestedPriceNotStored`. Extend `TestE2E_FullFlow` with an asset branch.
- [ ] **Step 2:** Implement the tool (same shape as `create_job_draft`). Run the tests. Expected: PASS.
- [ ] **Step 3:** Run `graphify update .`, update ADR-060, and report. **Stop.**

---

## Phase D: Clients and docs

### Task D1: Staging deploy and client UAT

- [ ] **Step 1:** Deploy to staging per `docs/runbooks/deploy.md`, adding the new secrets `MCP_CONFIRM_SECRET`, `GEN_RECEIPT_SIGNING_KEY`/`KID` and `GEN_RECEIPT_PUBLIC_KEYS` to the staging env (never to git).
- [ ] **Step 2:** For each client in spec §11 (Claude Code, Claude web, Claude desktop, ChatGPT developer mode, MCP Inspector), run the UAT checklist: connect, untick one scope, search, quote → confirm (elicitation or link) → run, job draft opens on web, refresh after 15 min, revoke, reconnect. Record pass/fail and observed callback, registration path and elicitation support in ADR-060 §Client compatibility.

### Task D2: Docs

- [ ] **Step 1:** `docs/runbooks/mcp-connect.md`: user steps per client, how to revoke, the "reconnect after a lost refresh" behaviour, receipt key rotation steps (spec §9.2), and the CIMD stale window.
- [ ] **Step 2:** Add lines to CLAUDE.md (Monorepo: `services/mcp-server/`; Kiến trúc: MCP tokens `aud=prova-mcp` only on the gateway allowlist, ADR-060) and copy them to AGENTS.md. Update the HANDOVERs of billing, job and asset ("sửa gì mở file nào" rows for quotes, receipts and from-generation).
- [ ] **Step 3:** Set ADR-060 to Accepted after owner UAT. Commit `docs(mcp-server): runbook, ADR-060 accepted, CLAUDE.md lines`.
