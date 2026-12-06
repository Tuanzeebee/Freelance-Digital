# ADR-064: Signed, anchored evidence receipts for asset checks (PE-1 Part B)

- **Status:** Accepted (03/12/2026, owner at STOP E, D-22; proposed 02/12/2026 on branch `feature/verified-evidence`)
- **Context:** spec `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §5–§6, plan `docs/superpowers/plans/2026-12-02-verified-pe1-part-b.md` (owner decisions B-1…B-6, D-15). Builds on Part A (per-check report, PR #134) and on the anchoring of ADR-004 / ADR-006 / ADR-017.

## Context

Part A made `GET /assets/:id/verification` say what was checked, what was not and what a result does not prove, but every line was derived from older records ("legacy"). Nothing let a buyer check the report or a downloaded file without trusting Prova's database.

## Decision

| # | Decision |
|---|---|
| D1 | asset-worker issues **receipts** after a bundle is sealed: L1 `L1_INTEGRITY` (decrypt the stored original, re-hash it, compare with `content_hash`) and L2 `L2_CHECKS` (archive, malware rescan, catalogue checks, similarity copied from the stored report). `registry.confirmed` adds an L1 naming the on-chain id. A failed L1 is a finding, written and shown; it never changes the asset status, and no L2 follows it. |
| D2 | A receipt is a compact EdDSA JWS (`typ prova-evidence+jwt`, kid = first 16 hex of sha256(public key)). The payload holds the bundle hash, file root, counts and check results, never an account id or a per-file hash. Key: `EVIDENCE_SIGNING_KEY` on asset-worker only; `EVIDENCE_PUBLIC_KEYS` (rotated-out keys kept) on both processes and at `GET /assets/receipt-keys`. Separate from the MCP generation key (B-2). |
| D3 | Receipts of an asset form a chain: `event_hash = sha256(prev_hash ‖ sha256(jws))`, and the signed `prev` repeats `prev_hash`. Tables are append-only (row triggers); the down migration refuses while receipts exist. |
| D4 | Every `EVIDENCE_ANCHOR_INTERVAL` (10 m) unanchored receipts are batched into the same Merkle tree as escrow, dispute and job-service and sent as `anchor.requested` through the outbox. Results for other services' batches are ignored (id **and** root must match); a batch not anchored after `EVIDENCE_ANCHOR_RETRY` (30 m) is requested again. Locally on Anvil; Fuji only at an approved staging deploy (B-1). |
| D5 | `file_root` = Merkle root over `sha256('prova-file-v1' 0x00 name 0x00 uint64be(size) sha256(content))`, raw zip names sorted by bytes. Only the root is public; `asset_files` stays private (catalogue matching, moderators). |
| D6 | Coverage rules: malware is `full` only when ClamAV read every byte and its version was recorded (B-3). `catalogue_files`: files ≥ 64 bytes, a hash held by ≥ 5 owners is common and ignored, a match is `attention` with counts only, matched asset ids for moderators only (B-4). Similarity stays at most `partial`. |
| D7 | The report uses only receipts that verify against a published key and name the current `content_hash`; the latest per level wins. `evidence_status`: `available`, `pending` (sealed, not yet issued) or `unavailable`. |
| D8 | Independent checks: `/verify?asset=` verifies signatures (WebCrypto Ed25519; without it the page gives no verdict and shows the script), the chain, the Merkle path and the anchor tx from an RPC the visitor picks, and re-hashes a downloaded `.zip` up to 200 MB in the browser (B-6). `scripts/verify_asset.mjs` (Node 20 stdlib) does the same: exit 0 verified, 1 failed, 2 could not check or not anchored yet. |
| D9 | `EVIDENCE_ENABLED=false` (default) is exactly Part A. Backfill when on: 20 sealed assets per sweep tick (B-5). |

## Consequences

- The signature proves that a key Prova publishes signed the result; the anchor proves the receipt existed at that block. Neither proves the content is original, safe or useful: each check keeps its "does not prove" list.
- A database edit is caught by anyone holding the published keys (chain or signature breaks); someone holding the signing key could still sign false results, which is why the key lives only on asset-worker and in Vault in production.
- `content_hash` did not move (golden vectors recorded before the change).

## Evidence (local, 02/12/2026)

- `e2e_evidence.py` 32/32 on the p3e2e stack with Anvil (33/33 with `--big`); browser `/verify` verified and the downloaded bundle matched.
- Tamper runs, each reported as failed: one file changed in the zip (script exit 1), a receipt row edited with the trigger disabled (exit 1, ignored by the report; a plain UPDATE is refused), one ciphertext byte flipped in MinIO (signed L1 `failed`, no L2, status unchanged, metric + SECURITY log).
- 472 MiB stored zip (119 files): L1 + L2 issued 8.2 s after `PASSED`, asset-worker peak 235 MiB during the evidence job.
- Rollback drill: flag off on the new image gives the Part A report and no receipts; the Part A image (18badd22) runs on the new schema (p6 28/28, p5 31/31, list p95 3.8 ms, search p95 5.6 ms); rolled forward with the flag on, `e2e_evidence.py` 32/32 again.
- Regressions: asset-service, api-gateway, mcp-server, dispute-, job-, notification-service (`go-filescan` users) and `go-filescan` Go tests all pass; E2E p3 35/35, p4 16/16, p6 28/28, p7 15/15; web 2250/2250, `verify_asset.test.mjs` 11/11.

## Known limitations after PE-1 (spec §15)

- Originality is still not established for modified copies, TypeScript, Dart, images or documents; similarity stays at most `partial`.
- A receipt proves what Prova's worker recorded and signed, not that the recording was right.
- One PDF (first 20 % of its pages, 1..5), up to 12 images and one workflow per preview.
- No automatic screenshots, video, Office files or interactive previews (PE-2, PE-3).
- Ownership on chain does not move the platform account when the ERC-721 is transferred (audit G4).
- Watermarks and 15-minute keys deter copying; they do not prevent screenshots.

## Addendum: Part C, watermarked previews (Proposed 02/12/2026, branch `feature/verified-preview`)

Owner decisions D-17 (C-1…C-7), spec §5–§8, plan `docs/superpowers/plans/2026-12-02-verified-pe1-part-c.md`.

| # | Decision |
|---|---|
| C1 | Two preview kinds rendered by asset-worker from the **sealed** bundle: `images` (PNG/JPEG/WebP by magic bytes, ≤ 48 candidates, the seller ticks 1–12, none pre-ticked) and `workflow` (one n8n `.json`, projected to node id, name, type, position and connections; everything else is dropped by building a new object). Raw HTML/CSS/JS is never run (D-2). |
| C2 | Pages are JPEG `thumb` 480 px and `lg` 1600 px with the watermark burned into the pixels (`prova-wm-v1`: "PROVA PREVIEW · <asset8>", tiled at −30°, 18 %). Every page goes through the existing NSFW queue (kind `preview`); fail-closed: no verdict, no page. |
| C3 | Nothing is public until the seller reviews the output and publishes it by sending back the `output_hash` they saw (409 `PREVIEW_CHANGED` otherwise); a workflow is published with `names` or `generic` labels. Publishing issues a **P1_RENDER** receipt in the same chain as L1/L2: asset id, bundle version, `content_hash`, preview hash, selected sources (path, size, sha256), per-page output hashes or the graph sha256, renderer, watermark policy, render time. |
| C3 note (06–07/12/2026) | The owner allowed one exception to "reviews the output", in the upload form only: turning the previews switch on is the seller's confirmation, given before the output exists. The preview is created with `auto_publish` (asset-service migration 0023) and asset-worker publishes it as soon as it is READY, with names labels, under the same rules as a manual publish (READY at its attempt, its current hash, P1_RENDER queued), even when the seller has left the page. Every publish clears the flag, so a re-render or an unpublish is never undone. The edit page keeps review-then-publish. Spec `docs/superpowers/specs/2026-12-05-upload-preview-design.md` §2, §3.3. |
| C4 | Pages are served only with a random 15-minute key (`POST /assets/:id/preview-sessions`, 30/min at the gateway and the service). Redis keeps a sha256 of each key and a set per preview, so unpublish, delete, moderator disable and supersede revoke every key at once; each page request also re-checks the preview row and asset access as the key's viewer. Headers: `image/jpeg`, `private, no-store`, `nosniff`, CSP `default-src 'none'`. |
| C5 | Each view logs an account id or a random guest session id, never an IP or a fingerprint; rows older than 90 days are deleted by the sweep. |
| C6 | Every claim and write is fenced by `attempt` (CAS on status + attempt, objects under `previews/<id>/<attempt>/`), so a stale or re-queued worker cannot publish an older render. A sealed child version supersedes the parent's previews (`FAILED: SUPERSEDED`); nothing re-renders on its own. |
| C7 | Moderators disable a preview from the admin asset drawer with a 5–500 character reason; who, when and why are stored. `PREVIEW_ENABLED=false` (default) makes every preview route 404 and hides the UI; rows and objects stay private. |

Consequences: a watermark and short keys do not stop screenshots or screen recording, and the UI says so under every viewer. The P1 receipt proves which bytes Prova published from which files; it says nothing about the content's quality or originality.

### Part C evidence (local, 02/12/2026)

- `e2e_preview.py` 62/62 on the p3e2e stack with Anvil and the real NSFW model (three full runs: after each fix below and after the roll-forward): Windows-zipped image pack with an SVG renamed `.png`, a bomb header and a 6 MB file, candidates unticked, 12 rendered, moderated, published by reviewed hash; P1_RENDER anchored and `verify_asset.mjs` VERIFIED; served bytes equal the receipt's output hashes; headers as in C4; no IP column in `preview_views`.
- Redis revocation: unpublish, republish and moderator disable each turn a live key 403 at once and empty the preview's key set; supersede by a sealed child version does the same.
- NSFW failure: with ai-service stopped the preview stays `MODERATING` and private; started again, it reaches `READY` with no one acting.
- Stale job: a second asset-worker re-claims a running render; only the newest attempt's pages and objects remain.
- Secrets: an n8n bundle with 12 planted secrets (parameters, credentials, pinData, staticData, webhookId, notes, meta, settings, versionId); none in the owner or guest API, the DB row, the receipts or the asset-service/asset-worker logs.
- 12 images of 1800×1200: select → READY 6–11 s, asset-worker peak 208–234 MiB.
- Found and fixed during the run: a worker that lost its claim could leave its uploads behind after the sweep had purged its attempt (it now removes them); `basicfont` has no "·", so the watermark separator was a solid box (now a drawn dot).
- Rollback drill: `PREVIEW_ENABLED=false` on the new image: every preview route 404 (gateway and service), published rows untouched, `e2e_evidence.py` 32/32; the Part B image on schema 0019: `e2e_evidence.py` 32/32, p6 28/28; rolled forward with the flag on: `e2e_preview.py` 62/62.
- Regressions: asset-service, job-service (`go-imaging` users), api-gateway, mcp-server, `go-imaging` Go tests; ai-service moderation 17 passed; web 2272/2272, tsc clean; E2E p3 35/35, p4 16/16, p6 28/28, p7 15/15 (p3, p6, p7 with ai-service stopped, as the e2e README says: its live detection consumer races the scripts' injected verdicts), `e2e_evidence.py` 32/32, `e2e_images.py` 29/29, p5 31/31 (list p95 3.6 ms, search p95 5.7 ms).
- Browser: buyer Pages/Workflow tabs as a guest on the real stack, seller review and admin disable, light and dark, 1280 and 375 px.

### Part C hardening (local, 02/12/2026)

- Preview keys in URLs and logs: the gateway and asset-service keep no access log and their metrics label routes by template. Caddy has no access log either, but its error log records the request URI (a 502 while an upstream restarts was enough to write a live key). The global `log default` of `infrastructure/docker/caddy/Caddyfile` now replaces `s`, `token`, `code` and `state` query values and the path tokens of `/downloads/`, `/evidence-links/` and `/kyc/handoff/` with `REDACTED` (download tokens, dispute evidence links, KYC handoff tokens and the OAuth callback were exposed the same way). `scripts/check-caddy-log-redaction.sh` runs the real Caddyfile in the production image: it leaked on the old file and is clean now, and it also checks that nothing else in the URI is cut. A gateway test checks that a failing upstream echoes the key neither in a log line nor in the error body.
- Revocation: a buyer's key is bound to the publication it was issued for (`published_at`), so if Redis fails between unpublish and revoke, publishing again does not bring the old key back.
- Generic labels also renumber node ids (`n1…nN`): n8n ids are free text and could carry step names. `names` keeps the ids (C-6).
- Seller UI: deleting a preview asks first; a published one says buyers lose it and open links are revoked.
- Checks: asset-service (with Redis) and api-gateway Go suites, web 2273/2273 + tsc + eslint, the Caddy script clean, `e2e_preview.py` 63/63 on the rebuilt image (free-text node ids in the fixture, republish keeps the old key 403).

## Addendum: Part D, PDF previews (02/12/2026, branch `feature/verified-pdf`, D-18, D-19)

| # | Decision |
|---|---|
| D1 | A pdf preview names one `.pdf` member of the sealed bundle; the worker checks the `%PDF-` magic and sends the bytes to `pdf-renderer`. The first `min(5, max(1, floor(page_count / 5)))` pages are rendered (D18-5, no page picker); the seller reviews them like image pages. |
| D2 | `pdf-renderer` is the asset-service image's third entrypoint in its own container: no environment beyond its own, read-only root, tmpfs cache, `cap_drop: ALL`, no-new-privileges, 64 pids, 768 MiB, 0.5 CPU, only on the internal `render` network shared with asset-worker (D18-3). Each document runs in a child process with an empty environment: PDFium compiled to WASM (go-pdfium v1.21.5, wazero v1.12.0) with an empty filesystem, 192 MiB guest memory, killed at 20 s. One document at a time. |
| D3 | asset-worker treats the answer as untrusted (sizes, counts, page numbers), decodes every JPEG again and burns the watermark; then the Part C pipeline unchanged (NSFW moderation, publish by hash, 15-minute keys, revocation). `P1_RENDER` names the PDF as the single source and `pdf-renderer/pdfium-wasm` with its build as the renderer. |
| D4 | Busy or unreachable renderer: two in-job waits (2 s, 8 s), then the queue, then `FAILED: RENDERER_OFF` at the third attempt; images and workflow do not depend on it. |
| D5 | `PREVIEW_PDF_ENABLED=false` (default) hides published PDF previews at once (list, session, page; old keys 403), offers no pdf and fails queued ones `RENDERER_OFF` (D18-8). Buyers see a separate "Tài liệu / Document" tab (D18-6); renderer metrics only in the log (D18-7). |

Consequences: two new Go dependencies with a prebuilt `pdfium.wasm` that cannot be reproduced (pinned by `go.sum`, NOTICE). PDFium gets memory-safety fixes often, so the renderer needs a monthly bump; the two isolation layers are what make a missed bump survivable.

### Part D evidence (local, 02/12/2026)

- G0 on the Oracle VPS (spec §9.6): warm init 0.31–0.47 s, 5 pages of a real 13-page deck 4.0–4.2 s, cold init 24 s, cgroup peak 605 MB, gateway `/health` P99 3.4 ms during (1.0–1.5 ms before); owner ruled pass (D-19).
- `cmd/pdf-renderer` tests: the host filesystem is not reachable from the guest; the 13 probe fixtures (corrupt, truncated, not a PDF and encrypted refused; bombs trapped as `PDF_LIMIT`; a 20000 × 20000 image rendered in the box or cut at the deadline); 20 hostile files in a row leave the parent healthy; deadline kill leaves no child; a tampered compilation cache is refused and rebuilt; the child environment has three entries. Green as well inside a container with 768 MiB and 0.5 CPU.
- Dependencies: `go list -deps ./cmd/pdf-renderer` holds go-pdfium, wazero, go-commons-pool, uuid, x/sys, x/text (no gRPC, go-plugin, wago, wazy); the API and asset-worker binaries link neither go-pdfium nor wazero; govulncheck 0 reachable.
- `e2e_preview.py` 84/84 with `PREVIEW_PDF_ENABLED=true`: the real 13-page UNIHACK deck in a Windows-zipped bundle → 2 pages READY in 4–6 s, moderated, published by hash, `P1_RENDER` anchored on Anvil with the PDF's sha256 and the renderer build, `verify_asset.mjs` VERIFIED, guest bytes equal the receipt; an encrypted PDF refused at upload by ClamAV; a fake `.pdf` → `PDF_CORRUPT`; renderer stopped → an image preview still scans, the PDF preview ends `RENDERER_OFF`; flag off → published PDF hidden, old key 403, pdf not offered, image preview untouched; flag on → back.
- Resources on the local stack: pdf-renderer idle 24–45 MiB; one document: child CPU 1.2–1.4 s, child peak RSS 189 MB, wall 2.4–2.8 s, container peak 99–228 MiB (docker stats sampling); asset-worker peak 205–214 MiB.
- Regression on the Part D image with `PREVIEW_PDF_ENABLED=false` (03/12/2026): `e2e_preview.py` 63/63 (section D skipped), `e2e_evidence.py` 32/32, `e2e_images.py` 29/29, `e2e_p4.py` 16/16, `e2e_p3.py` 35/35 with ai-service stopped. An earlier run of `e2e_preview.py` lost its gateway connection after 61 passes (Windows port proxy, `WinError 10054`); a rerun after restarting the gateway passed.
- `scripts/test-pdf-renderer-isolation.sh`: ISOLATED (no route to Postgres, Redis, MinIO, RabbitMQ, asset-service or the gateway by name or IP, none to 169.254.169.254, 1.1.1.1, 8.8.8.8, no Internet DNS; read-only, cap_drop ALL, no-new-privileges, 64 pids, 768 MiB, 0.5 CPU, only on the internal network; PID 1 uid 65532 with no capability; environment PATH and SSL_CERT_FILE only; asset-worker reaches `/health`).

## Part E evidence (local, 03/12/2026, branch `feature/verified-close`)

- Monitoring: `asset_preview_failures_total{strategy,code}` counts a preview only when it moves to FAILED (job failure, all pages rejected by moderation, sweep give-up, expired selection; a lost claim, SUPERSEDED, CHANGED and DELETED are not counted); unknown labels collapse to `other`. Grafana `asset-preview.json` reads Prometheus only (no log shipper to Loki); per-queue RabbitMQ depth comes from a new `rabbitmq-queues` scrape of `/metrics/detailed`. `promtool check config` and `check rules` (17/17) pass.
- Go: every service `./...` in `golang:1.26-alpine`, green. gosec: no finding new against `main` after fixing one (the renderer's cache hash followed a symlink out of its directory; now walked through `os.Root`, with a test). govulncheck on go1.26.11: 9 of 10 services clean; blockchain-service has 2 reachable advisories (otel/trace, gorilla/websocket) that predate PE-1 and are left to the owner.
- Web: vitest 2278/2278, `next build` OK. Mobile: `flutter analyze` clean, 816 tests. ai-service: 361 passed, 46 skipped. Contracts unchanged.
- E2E with all three flags on: preview 84/84, evidence 32/32, images 29/29, licenses 29/29, cart 23/23, p4 16/16, p6 28/28, p7 15/15, persona 10/10, p3 35/35, admin 34/34, billing 42/42, escrow 86/86, dispute 177/177, job 165/165, `uat_web_licenses` 21/21, MCP `TestE2E_FullFlow` PASS. Isolation script ISOLATED, Caddy log redaction clean.
- Rollback drill: the `main` asset image (71313a05) with all flags off on the PE-1 schema (migration 0020) and the renderer stopped: licenses 29/29, cart 23/23, p3 35/35, p4 16/16. Rolling back the image is enough; no down migration is needed.
