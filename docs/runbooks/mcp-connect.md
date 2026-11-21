# Connecting AI apps to Prova over MCP (ADR-060)

Prova's MCP server is at `https://provaspace.app/mcp`. An AI app (Claude, ChatGPT, …) connects with OAuth: the user signs in to Prova, ticks the permissions to grant, and the app gets a 15-minute access token plus a refresh token. Nothing is published, edited or paid without the user: AI runs need a cost confirmation by the user, drafts are reviewed and published on Prova Web.

## For users

| App | How to add Prova |
|---|---|
| Claude Code | `claude mcp add --transport http prova https://provaspace.app/mcp`, then `/mcp` → Authenticate. The browser opens Prova's consent page. |
| Claude (web, desktop) | Settings → Connectors → Add custom connector → URL `https://provaspace.app/mcp` → Connect. |
| ChatGPT | Settings → Apps → developer mode → Create app → MCP URL `https://provaspace.app/mcp`, authentication OAuth. |
| MCP Inspector | `npx @modelcontextprotocol/inspector`, transport Streamable HTTP, URL above, OAuth. |

On the consent page, untick anything you don't want to allow:

| Permission | What the app can do |
|---|---|
| `search` | Read open jobs, public profiles and the skills on your profile |
| `credits` | See your Credit balance and history (read only) |
| `ai.generate` | Ask Prova AI to work on your content. Every run that costs Credits is priced first, and **you** confirm it: in a Prova prompt inside the app if it supports one, otherwise on the page `https://provaspace.app/ai/confirm/<id>` the app links to. The app's own "allow this tool" dialog does not count as that confirmation. |
| `drafts.create` | Make job or asset **drafts** from Prova AI results. You review, edit and publish them on Prova. |

- **Disconnect**: Prova → Settings → Connected apps → Disconnect. The app's refresh token stops working at once; an access token already issued lasts at most 15 minutes (the same as Prova's web tokens). It cannot spend Credits in that time without your confirmation.
- **"Reconnect the app"**: refresh tokens rotate on every use, and Prova treats a reused one as stolen and ends that connection. An app that lost a refresh response (crash, network) has to connect again. A connection also ends after 7 days.
- **Asset drafts** need a wallet linked on Prova (as uploading does). The draft has no file: open its link, add the `.zip` and continue as usual. A draft with no file is dropped after 24 hours, like any draft that never got its upload.
- **Prices**: the AI's suggested price for an asset is shown in the app only, never stored. An asset gets its price on Prova after on-chain registration.

## For operators

### Secrets (staging and production, never in git)

| Variable | Where | Value |
|---|---|---|
| `MCP_CONFIRM_SECRET` | mcp-server **and** billing-service | 32+ random chars, same value in both. Signs "the user accepted the elicitation". |
| `GEN_RECEIPT_SIGNING_KEY` | billing-service only | Ed25519 PKCS#8, PEM or one-line base64 DER |
| `GEN_RECEIPT_PUBLIC_KEYS` | job-service, asset-service | `{"<kid>":"<base64 raw public key>"}` |
| `OAUTH_ISSUER` | user-service, api-gateway, mcp-server | `https://provaspace.app` |
| `OAUTH_CODE_KEY` | user-service | 32+ random chars (hashed into the code key); keeps authorization codes valid across restarts |

`bash scripts/gen-receipt-key.sh --print` prints a new receipt key pair (local `.env` without `--print`). `kid` is the first 16 hex characters of `sha256(public key)`; billing derives it from the private key.

### Receipt key rotation (spec §9.2)

1. Generate a new pair. Add its public key to `GEN_RECEIPT_PUBLIC_KEYS` of job-service and asset-service **next to** the old one; deploy them.
2. Set billing's `GEN_RECEIPT_SIGNING_KEY` to the new private key; deploy billing.
3. After 24 hours (the longest receipt lifetime) remove the old public key.

Key compromise: remove the old `kid` from the verifiers at once. Unused receipts signed with it stop working; users re-run the AI (their Credits for that run are not refunded).

### Client metadata documents (CIMD)

Apps identified by a `https://` client id are fetched from that URL (no redirects, public IPs only, 64 KiB, 5 s). The document is cached for its `Cache-Control` lifetime clamped to 5 min–24 h; if the host is down, a cached copy is used for up to 24 h more, then the app is refused with `invalid_client` until its host is back.

### Checks

- `curl -s https://provaspace.app/.well-known/oauth-protected-resource/mcp` → the resource, `authorization_servers`, four scopes.
- `curl -si -X POST https://provaspace.app/mcp` → `401` with `WWW-Authenticate: Bearer resource_metadata=…`.
- End-to-end on an isolated local stack: `bash services/mcp-server/test/e2e/run.sh` (`run.sh down` removes it).
- Logs (`docker compose logs mcp-server`) show tool name, latency, account and error flag; never tokens, inputs, outputs or receipts.
