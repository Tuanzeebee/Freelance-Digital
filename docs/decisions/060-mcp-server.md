# ADR-060: Prova MCP server and OAuth authorization server

- **Status:** Proposed (21/11/2026, code on `feature/mcp-server`, awaiting owner review and client UAT)
- **Context:** spec `docs/superpowers/specs/2026-11-21-prova-mcp-server-design.md`, plan `docs/superpowers/plans/2026-11-21-prova-mcp-server.md`. Related: ADR-048 (AI Credits), ADR-059 (AI job assist), ADR-010 (login), ADR-050 (licenses).

## Context

Users want to use Prova from Claude Code, Claude and ChatGPT in natural language: search jobs and freelancers, run Prova's AI to turn a request or document into a job or asset, and create drafts, without clicking through the web UI. Those clients connect to remote MCP servers with OAuth 2.1. Prova had only 15-minute web JWTs and no authorization server.

## Decision

| # | Decision (owner, 21/11/2026) |
|---|---|
| Q1 | Every "AI analyses or fills a form" action through MCP runs on Prova's AI and spends Credits like the web (ADR-048). |
| Q2 | Drafts only from a succeeded `generation_id`, one draft per generation (DB `UNIQUE`, `409` with the existing id), `source_generation_id` stored. |
| Q3 | No MCP tool edits or publishes. The draft tool returns `{draft_id, status, url}` and the user finishes on Prova Web. |
| Q4 | Prova is its own OAuth 2.1 authorization server inside user-service: code + PKCE S256, DCR and Client ID Metadata Documents, consent per scope, connected apps page, access token `aud=prova-mcp` 15 min, refresh rotation with reuse detection, 7-day fixed family. |
| Q5 | Cost confirmation is verified by the server: a 10-minute quote, confirmed by MCP elicitation (signed by mcp-server) or on `/ai/confirm/<quote>`; a model-sent "confirmed" is never accepted. |
| Q6 | A thin stateless Go `services/mcp-server`; every business call goes through the Gateway. Billing signs Ed25519 generation receipts that job/asset services verify offline. |
| Q7 | Dependencies: `github.com/zitadel/oidc/v3` v3.52.0, `github.com/modelcontextprotocol/go-sdk` v1.8.0. |
| Q8 | Strict refresh reuse detection (no grace window), fixed 7-day family, `asset_draft_fill` = 50 Credits, file-less asset draft + `upload-session` in Module 03. |

### Dependencies

- `ory/fosite` was rejected: v0.49.0 (12/12/2024) pins `go-jose/v3 v3.0.3`, which has unfixed advisories (GHSA-mgcc-cww5-fp2q high, GHSA-vvm8-gf78-28g4, GHSA-4w3g-jfj2-cw2q) and misses GHSA-c6gw-w398-hv78 and GHSA-78h2-9frx-2jm8 fixes.
- `zitadel/oidc/v3` v3.52.0: Apache-2.0, `go-jose/v4 v4.1.9`, no open advisory. user-service `go.mod` moved to `go 1.26.0` because the module requires it.
- `go-sdk` v1.8.0: Apache-2.0 (older parts MIT); GHSA-wvj2-96wp-fq3f, GHSA-xw59-hvm2-8pj6, GHSA-89xv-2j6f-qhc8 and GHSA-q382-vc8q-7jhj are fixed in it.
- Gate (21/11/2026, `golang:1.26-alpine`, go1.26.11): `go mod verify` → all modules verified; `govulncheck ./...` on user-service → **0 vulnerabilities reachable**. The uncalled findings are all in modules already used before this change (`golang.org/x/net` v0.57.0, `golang.org/x/crypto` v0.54.0, `gofiber/fiber/v2` v2.52.12, `valyala/fasthttp` v1.51.0, `klauspost/compress` v1.17.9), none in `zitadel/oidc` or `go-jose`.

### What the library gives and what Prova adds

zitadel/oidc's `op` provides the authorize, token and revocation endpoints, PKCE verification for public clients, refresh grants and JWT signing. Prova adds:
- S256-only PKCE (`op` alone would accept `plain`);
- the RFC 8707 `resource` check and an RFC 8414 document (served for both well-known names);
- single-use codes (`op` does not delete an auth request after the exchange; `ConsumeAuthRequest` does it in the token transaction);
- rotation with family revocation on reuse;
- DCR and the CIMD resolver with its SSRF guard;
- consent.

`op` issues a refresh token only when `offline_access` is in the request, so the storage adds it internally. It never reaches the user or the token's `scope` claim.

## Consequences

- MCP access tokens use `iss` = the OAuth issuer URL (`https://provaspace.app`), not `freelance-digital/user-service`. The Gateway verifies them with their own issuer and audience, so a web token never passes as an MCP token and vice versa.
- A client that loses a refresh response must reconnect (strict reuse detection).
- A user re-consents each connected app at least weekly.

- Revoking a connected app ends its refresh token at once; an issued access token lives out its 15 minutes (no online revocation check, the same as web tokens). It cannot spend Credits without the human's confirmation.
- Declining a cost is always safe, so an MCP client may cancel a quote; confirming stays web-only or signed by mcp-server after an elicitation.

## Verification

Local, 21/11/2026, `feature/mcp-server` (details per task in the plan ledger):

| Area | Evidence |
|---|---|
| OAuth AS (user-service) | `go-test.sh user-service ./...` ok: DCR rules, CIMD SSRF/cache/stale window, PKCE S256 only, code single use, refresh rotation, strict reuse → family revoked + audit, 10 concurrent refreshes → one success, revoke by grant |
| Gateway | Guard test walks the whole route table with an all-scope MCP token: only the allowlist answers; SSE streams through `streamProxy` |
| Quotes (billing) | `QuoteUsecase` 12 tests incl. 10 concurrent runs → one generation, one hold; expiry, cost change, insufficient Credits; forged/stale/replayed elicitation signatures refused |
| Receipts | go-auth: alg none / HS256-with-public-key / RS256 / unknown kid / typ / aud / iss / sv / exp / iat / status / action / account / one byte or NFD change of output all refused; rotation with two kids |
| Drafts | job-service 12 + asset-service 11 integration tests: one draft per generation (10 concurrent → 1), soft-deleted → 409 `deleted`, unclear budget/level/type and price/license never stored, file-less asset draft + upload session, abandon sweep unchanged |
| MCP tools | mcp-server 22 tests with a real Streamable HTTP client: elicitation accept (signed confirm) / decline (cancel) / dismiss and no-support (web link), unknown `confirmed` argument rejected, receipt hidden from the model |
| End to end | `services/mcp-server/test/e2e/run.sh` on an isolated stack: DCR → consent → token → search → quote confirmed on the web → run → receipt → job draft (+409 replay) → refresh rotation → reuse kills the family → reconnect with one scope → revoke. PASS |
| Vulnerabilities | govulncheck: 0 reachable in user-service and mcp-server |

Open (needs the owner): staging secrets and deploy; client UAT per spec §11 (Claude Code, Claude web/desktop, ChatGPT developer mode, MCP Inspector) with the observed registration path, callback and elicitation support recorded below; then Accepted.

### Client compatibility (UAT, to fill)

| Client | Registration seen | Callback seen | Elicitation | Result |
|---|---|---|---|---|
| Claude Code | | | | |
| Claude web / desktop | | | | |
| ChatGPT developer mode | | | | |
| MCP Inspector | | | | |
