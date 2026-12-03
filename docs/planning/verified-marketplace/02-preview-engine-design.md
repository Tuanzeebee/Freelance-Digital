# Preview & Secure Execution Engine: design draft

Status: **direction approved 01/12/2026 (D-6), implementation not approved.** Nothing here is built. Where this draft and the PE-1 spec differ, the spec wins (PE-1 spec: `docs/superpowers/specs/2026-12-01-verified-pe1-design.md`). Source: owner module "Live Preview & Secure Execution Engine" (required, core). Audit: [00-audit.md](00-audit.md). Decisions: [01-decision-log.md](01-decision-log.md).

Labels: **REUSE** exists · **NEW** to build · **EXP** experimental · **EXT** needs outside infrastructure.

## 1. Principle

Build once, serve static, run only when nothing else works. A preview climbs the ladder only as far as its type needs:

| Level | Meaning | Runs seller code? | Where |
|---|---|---|---|
| P0 | Metadata: tree, README, approved images | no | REUSE |
| P1 | Rendered media: watermarked page/image/graph derived from the sealed bundle | no (parses it) | asset-worker, WASM for PDF |
| P2 | Interactive static files | no on our side; yes in the viewer's browser | preview-gateway, separate domain |
| P3 | Built static: Prova builds, then serves as P2 | yes, build time | external microVM |
| P4 | Live server runtime with TTL | yes, run time | external microVM |

## 2. Renderer per asset type

| Content | Detection | Buyer sees | Level | Original exposed |
|---|---|---|---|---|
| PNG, JPEG, WebP | magic bytes | up to 12 images, max 1600 px, watermark burned in | P1 | no (reduced copy) |
| PDF, ebook | magic bytes | first pages (default 5, max 20 %) as watermarked images | P1 | no |
| PPTX, DOCX, ODP | zip + content types | converted to PDF, then as above; until P3 exists the seller adds a PDF export | P3 | no |
| PSD, AI, Figma, Sketch | extension + magic | seller-exported PDF/images inside the bundle, labelled "seller-rendered" | P1 | no |
| Video, audio | magic bytes | 30 s clip, 480p / 96 kbps, watermark burned in | P3 | no (degraded excerpt) |
| n8n / workflow JSON | schema | node graph from a projection without credentials, URLs or parameters | P1 | no |
| HTML/CSS/JS without a build | `index.html`, no build script | screenshots + short scroll video (P3); interactive only by seller opt-in (P2) | P2/P3 | opt-in: **yes, the shipped files are the product** |
| React, Vue, Vite, Next static export | `package.json` + lockfile | interactive built app, no source maps | P3 | compiled output only |
| Next SSR, Node, Python web | framework + start command | live app, TTL | P4 | client bundle only |
| Library, CLI, smart contract | manifest | recorded run transcript (build + tests) | P3 | no |
| Flutter | `pubspec.yaml` | web build as P3 if it compiles, else images. No emulator: needs KVM | P3 | compiled output only |
| API, SaaS tool | manifest | belongs to the agent tool phase (metered "try it") | later | no |

Detection reads the zip listing and magic bytes in asset-worker; it never executes anything. Unknown content stays at P0 and says why.

## 3. Runtime evaluation (module §3)

| Option | Boundary | On this VM | Verdict |
|---|---|---|---|
| Docker + runc | shared kernel | yes | Not a boundary. Never used for seller code |
| gVisor (systrap) | user-space kernel, shared host kernel below it | possible, no KVM needed | Not here: ASSET_KEK, KYC key, chain keys and a flat network share the host |
| Firecracker | KVM microVM | **impossible**: no `/dev/kvm` (read on the VM 01/12) | Only on a provider |
| Kata | KVM microVM | impossible, same reason | Only on a provider |
| E2B | Firecracker microVM | EXT | **Recommended** |
| Vercel Sandbox | Firecracker microVM, egress firewall | EXT | Hobby includes 5 active-CPU hours/month, then creation pauses; commercial use on Hobby to be confirmed |
| Cloudflare Sandbox | managed containers | EXT | $5/month minimum, wildcard custom domain works; needs a TypeScript Worker plane, egress control not confirmed |
| Fly Machines | Firecracker microVM | EXT | REST API, low price; egress policy per machine not confirmed |

Why E2B: outbound can be off or allowlisted per sandbox and changed while it runs (registry during install, nothing afterwards); inbound can be private, with a traffic token header only our gateway holds; per-second billing; $100 one-time credit. Costs: 2 vCPU / 2 GiB is about $0.033 per 15 min; a 3 min 2 vCPU / 4 GiB build about $0.008 (own arithmetic from list prices). Open until PE-0: latency from Vietnam, Go client (REST, no official SDK assumed), session length and concurrency on the free tier.

Consequence to accept: **the seller's source is sent to a third party.** P3/P4 are therefore opt-in per asset, with the consent text version stored.

## 4. Architecture

```mermaid
flowchart LR
  S[Seller web] -->|upload| M[(MinIO staging)]
  S --> GW[api-gateway] --> AS[asset-service<br/>preview API, sessions, receipts]
  AS -->|outbox| Q[[RabbitMQ preview.*]]
  Q --> AW[asset-worker<br/>has KEK: decrypt, detect, strip secrets,<br/>P1 render, orchestrate, sign receipts]
  AW -->|input tarball, no keys| SB[External microVM<br/>build / run, egress allowlist]
  SB -->|output via API| AW
  AW -->|checked output| P[(MinIO asset-previews)]
  B[Buyer web<br/>provaspace.app] -->|session request| GW
  B -->|iframe| PG[preview-gateway<br/>separate domain, no DB, no KEK, no queue]
  PG -->|read-only bucket user| P
  PG -->|traffic token, P4 only| SB
  AW -->|anchor.requested| BC[blockchain-service] --> F[Avalanche Fuji]
```

- No new business service. `asset-service` and `asset-worker` gain the preview domain. `preview-gateway` is one small extra container, because internet-facing untrusted content must not share a process, credentials or network with them.
- `preview-gateway` sits on its own Docker network with Caddy and MinIO only. MinIO user: read-only on `asset-previews`.
- Signing keys never enter a sandbox. Untrusted code could steal them, so the orchestrator signs what it observed.
- P4 needs the gateway to find a sandbox: a Redis ACL user limited to read `preview:*`. Enabling Redis ACL and splitting the network (27/11 audit, wave B item 3) is part of PE-4, before it opens.

### Session URL

`https://<label>.<preview-domain>/…` with `label = base32(preview_id[16] ‖ exp[4] ‖ HMAC-SHA256[:16])`, 58 characters (limit 63). Stateless, no cookie (third-party cookies are blocked in iframes), each session its own origin. TTL 15 min, renewed by the parent page. Disabling a preview deletes its objects, so it stops at once.

TLS: one wildcard certificate, because per-session certificates would hit the certificate authority's weekly limit. Preview zone on Cloudflare free DNS, proxied, Origin CA certificate loaded by Caddy: no custom Caddy build. ADR-057's reasons against proxying the main domain (per-IP limits, 100 MB body) do not apply to read-only previews. Submit the domain to the Public Suffix List.

## 5. Lifecycle

`asset_previews.status`: `QUEUED → VALIDATING → RENDERING | BUILDING → READY`, or `FAILED` (with an error code), `EXPIRED`, `DISABLED` (moderator). The asset state machine does not change; listing never requires a preview.

1. Finalised bundle (sealed original exists), or the seller's "Create preview".
2. asset-worker decrypts to a temp file, re-checks `content_hash`, normalises names (backslash, absolute, drive, symlink, case collision), detects the strategy.
3. Secret pass: `.env*`, private keys and token patterns are removed from the input and reported to the seller.
4. P1 renders in process. P3/P4 publish `preview.build`; prefetch 1, so one build at a time.
5. Install phase: egress only to the package registry; lifecycle scripts run only inside the microVM. Build phase: egress off.
6. Output pass: only the output directory, size/file caps, no source maps, no file byte-identical to a source file except allowed media, ClamAV.
7. READY. Cache key = `sha256(content_hash ‖ strategy ‖ toolchain ‖ config)`; a hit skips the build.
8. P4: start on the first session, health check, idle stop 3 min, hard stop 15 min, at most 3 at once, queue with position beyond that.
9. Sweeper (existing pattern): kills orphans by provider listing, expires artifacts 30 days after the last view, closes stale rows.

Error codes shown in plain Vietnamese/English: `NO_LOCKFILE`, `UNSUPPORTED_FRAMEWORK`, `INSTALL_FAILED`, `BUILD_FAILED`, `BUILD_TIMEOUT`, `OUT_OF_MEMORY`, `OUTPUT_TOO_LARGE`, `START_FAILED`, `NEEDS_SECRET`, `PROVIDER_DOWN`, `QUOTA_REACHED`; each with the last 50 log lines, secrets masked.

## 6. Starting limits (placeholders until PE-0 measures them)

| | Build | Runtime | P1 render |
|---|---|---|---|
| CPU / RAM | 2 vCPU / 4 GiB | 1 vCPU / 1 GiB | 1 at a time, 256 MiB |
| Time | 5 min | 15 min, idle 3 min | 60 s |
| Disk / processes | 4 GiB / 256 | 1 GiB / 128 | temp file, size of the bundle |
| Network | registry, then none | none | none |
| Concurrency | 1 | 3 | 1 |
| Quota | 5 builds/day per seller | 10 sessions/day per buyer | 20/day per seller |

Monthly hard spend cap: at 100 % P3/P4 pause, P0–P2 keep working.

## 7. Preview page protection

- Iframe `sandbox="allow-scripts allow-same-origin allow-forms"`. It is cross-origin to the parent, so "same-origin" only means its own session origin. No top navigation, popups or downloads.
- Response headers: `frame-ancestors https://provaspace.app`, refuse `Sec-Fetch-Dest: document`, `connect-src 'self'`, `form-action 'none'`, `Referrer-Policy: no-referrer`, `nosniff`, `noindex`, no service worker.
- Burned-in watermark for P1 and media. For P2–P4 an overlay with a per-viewer tag, in the page and in the parent.
- Access events: one row per session issued (account, asset, time, outcome).
- Stated in the UI: **watermarks and download limits do not stop screenshots, recording or manual copying; anything interactive sends its compiled files to the viewer's browser.**

## 8. Receipts

Each receipt claims exactly one level. They are never merged into one badge.

| Level | Claim | Does not claim |
|---|---|---|
| L1 Source integrity | this bundle has this hash, the one registered | that the code is original or safe |
| L2 Checks | these scanners ran, on this many files, with these results | that unscanned files are clean |
| L3 Build | this declared command exited 0 and produced this digest, in this image | that the output is correct: a seller can write a build that does nothing |
| L4 Execution | it started and answered the health check under these limits | that it works for other inputs |
| L5 TEE | EXP, EXT: a measured image ran on attested hardware | that the code is correct |
| L6 ZK | EXP, EXT: one named property of one named computation | anything else |

Format: EdDSA JWS, `typ: prova-exec-receipt+jwt`, same key-id scheme as `packages/go-auth/receipt.go` (REUSE), no expiry, its own key. Claims: receipt id, level, asset id, on-chain asset id, source SHA-256 (canonical), manifest (lockfile hash, package list hash, command, image digest), runner (provider, region, limits), status, exit code, output digest, measured CPU/RAM/duration, started/finished, previous receipt hash.

Publishing: `GET /api/v1/assets/:id/receipts` (public for listed assets) and a public key document. Anchoring: the existing `anchor.requested` flow, no contract change. asset-service is the fourth Merkle user, which is when `merkle.go` says to extract `packages/go-merkle`. Independent check: the browser verify page and a standalone script, like `verify_contract_proof.py`.

## 9. Data and API

Migration `0018` (asset-service): `asset_previews`, `preview_sessions`, `exec_receipts` (hash chain), `receipt_anchor_batches` / `receipt_anchor_leaves`, view `admin_read.previews`. All additive; the down migration drops them.

| Route | Who |
|---|---|
| `POST /me/assets/:id/previews` (strategy, consent) · `GET` status and log · `DELETE` | owner |
| `GET /assets/:id/preview` (levels available, limits, disclaimer) | public if listed |
| `POST /assets/:id/preview-sessions` → `{url, expires_at}` | signed-in; P1 needs none |
| `GET /assets/:id/receipts`, `GET /receipts/:id`, key document | public |
| `POST /moderation/previews/:id/disable` | moderator |

MCP: no new route joins the allowlist in this module (the guard test stays as is). x402: untouched.

## 10. Experience

- **Seller:** a step in the existing upload flow and a tab in My assets: detected type, strategy, consent for P3/P4, live status, readable error with log, private test, publish toggle, receipts.
- **Buyer:** a "Preview" tab in the existing `PreviewPanel` on the asset page: start, time left, device width, restart, the checks list, buy button.
- **Admin:** a page in Prova Admin: queue, running sandboxes, spend against the cap, failures by code, top users, stop and disable.

## 11. Threats

| Threat | Control |
|---|---|
| Malicious install script | microVM only, registry-only egress, no keys inside |
| Sandbox reaches Prova | different provider and network; only the orchestrator connects out |
| Crypto mining, bandwidth abuse | time, CPU, egress off, quotas, spend cap |
| Phishing page on the preview domain | frame-only, separate domain, login for interactive previews, report + disable |
| Cookie or session theft | separate registrable domain, per-session origin, no cookies |
| Source leak through output | allowlisted output, no maps, byte-identity check, secret strip |
| Parser exploit (PDF) | WASM runtime, no filesystem or network |
| Forged receipt | Ed25519 key only in asset-worker, hash chain, anchor |
| Stolen session link | 15 min, frame-only, no-referrer |
| Bundle swap after preview | receipt and cache bound to `content_hash` |
| Provider compromise | no keys or user data inside; leaks the source being built (accepted through consent) |

## 12. Acceptance criteria to tests

| Criterion | Test |
|---|---|
| Seller uploads, gets a preview | E2E per strategy with fixture bundles |
| Buyer never gets the original | crawl every served object, compare hashes with every source file; none equal outside allowed media (opt-in raw HTML is excluded and labelled) |
| Right strategy per type | table test, one fixture per row of §2 |
| Understandable errors | one broken fixture per error code |
| Expiry and cleanup | clock-driven test, orphan sandbox test, provider list empty afterwards |
| Limits and network | hostile fixtures: fork bomb, memory hog, disk fill, infinite loop, egress to metadata, internal and public addresses; each must fail with a recorded reason |
| Independent evidence | verify with the script only; tamper each field, must fail |
| Nothing else broke | existing suites: asset E2E, contracts, MCP guard + E2E, x402 |

## 13. Phases

| Phase | Content | Needs |
|---|---|---|
| PE-0 | Spike: measure 3 builds and 2 runtimes on the provider, latency, egress tests; a report only | provider key |
| PE-1 | Preview model, queue, P1 renderers (images, PDF, workflow), seller/buyer UI, L1–L2 receipts with honest coverage, anchoring, verify | PDF dependency approval |
| PE-2 | preview-gateway, domain, P2 (seller-built `dist/`, opt-in raw HTML) | domain |
| PE-3 | External builder, P3 (React, Vue, Vite, Next export, Flutter web), documents and media, L3 receipts | provider, cap |
| PE-4 | Live runtime, sessions, idle stop, admin page, network split, L4 receipts | PE-3 |
| PE-5 | Git import: public repo at a commit, only from the seller's linked GitHub account | PE-3 |

Rollback: every phase is behind its own flag, off by default; migrations are additive.
