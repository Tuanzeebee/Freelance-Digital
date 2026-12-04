# ADR-065: Office document previews and interactive static-site previews (PE-2)

- **Status:** Proposed (04/12/2026, branch `feature/verified-pe2`; Accepted only at STOP D)
- **Context:** plan and spec `docs/superpowers/plans/2026-12-03-verified-pe2.md` (owner decisions Q1–Q8 of 03/12 and D-23 of 04/12). Extends ADR-064 (PE-1: receipts, watermarked image/workflow/PDF previews).

## Context

PE-1 previews cover images, n8n workflows and PDFs. Sellers of slide decks, documents and spreadsheets, and of static web templates, still had only the file tree and the README to show.

## Decision (Part A: Office documents)

| # | Decision |
|---|---|
| A1 | New strategy `office` for one PPTX, DOCX, XLSX, ODP, ODT, PPT or DOC member of the sealed bundle (≤ 20 MiB). asset-worker confirms the type from bytes (OOXML zip parts, ODF `mimetype`, OLE2 magic) and refuses encrypted files (`OFFICE_ENCRYPTED`) before any conversion. |
| A2 | `office-renderer` is its own image (Debian trixie + LibreOffice nogui, no Java, bundled Liberation/Carlito/Caladea/DejaVu fonts) and container: no environment but its own, read-only root, tmpfs `/work` and `/tmp`, `cap_drop: ALL`, no-new-privileges, 64 pids, 1 GiB, 0.5 CPU, only on the internal `render` network. One document at a time; each in a fresh temp dir with a fresh LibreOffice profile (macros disabled, links never updated), a process group with an empty environment, killed at 60 s, then removed. |
| A3 | Only pages 1–25 are exported to PDF: the PE-1 page rule `min(5, max(1, floor(pages/5)))` saturates at 25, so the preview is the same and the PDF stays small. The PDF then follows the PE-1 PDF path unchanged (pdf-renderer, watermark, NSFW, publish by hash, 15-minute keys). |
| A4 | `P1_RENDER` names the office file as the source and both renderers (LibreOffice version, pdf-renderer build) plus the sha256 of the intermediate PDF. |
| A5 | `PREVIEW_OFFICE_ENABLED=false` (default) hides published office previews at once, offers no office strategy and fails queued ones `RENDERER_OFF`. |

## Measurements (A0, dev box, amd64, 04/12/2026)

Each conversion in its own container with the caps above but 1 CPU: 20-slide PPTX 0.5 s, 59 MiB; 30-page DOCX 0.7–1.0 s, ≤ 105 MiB; 200k-cell XLSX 0.8 s with the page range (5 s, 325 MiB and a 53 MB PDF without it); 1M-cell XLSX 2.4 s, 72 MiB; 1,000-slide PPTX 6.4 s, 838 MiB (the known edge: above 1 GiB the kernel kills LibreOffice and the preview fails `OFFICE_LIMIT`). Image 775 MB. VPS gate G-A: asked with the staging step (Part C).

## Consequences

- LibreOffice parses untrusted files; the container boundary, the empty network and the per-document process are what contain a parser bug. The image must be bumped monthly.
- Fonts and layout can differ from the seller's Office; the buyer UI says so.

## Part A evidence (local, 04/12/2026, branch `feature/verified-pe2`)

- office-renderer tests with the real LibreOffice inside the image under the production restrictions (`--network none --read-only`, noexec `/tmp`, `cap_drop ALL`, 1 GiB, 64 pids): every format → PDF of at most 25 pages; the image has no script engine (no StarBasic runtime, no pyuno, no JRE), so a macro fixture never runs, under the hardened profile or a permissive one; a linked image is never fetched; corrupt OLE2 `.doc`/`.ppt` and a truncated `.docx` → `OFFICE_CORRUPT`; a 1,000-slide deck converts in 2.8 s; a 1M-cell sheet hits the 60 s deadline → `OFFICE_LIMIT`; 20 hostile files in a row leave the server healthy, the work dir empty and no LibreOffice process.
- Found and fixed: the kernel killing `soffice.bin` for memory left `oosplash` exiting normally, which read as `OFFICE_CORRUPT`; the server now compares the cgroup `oom_kill` counter around each document (`OFFICE_LIMIT`).
- `scripts/test-office-renderer-isolation.sh`: ISOLATED (no route to Postgres, Redis, MinIO, RabbitMQ, asset-service, the gateway or pdf-renderer by name or IP, no metadata, Internet or DNS; read-only, noexec tmpfs, init, `cap_drop ALL`, no-new-privileges, 64 pids, 1 GiB, 0.5 CPU, uid 65532, only on the internal `office` network). pdf-renderer still ISOLATED. arm64 image builds and runs LibreOffice under emulation.
- `e2e_office.py` 30/30 with all flags on: the seven formats READY (pptx 8 s cold, the others about 4 s each, office-renderer peak 58 MiB); pptx 12 slides → 2 pages, NSFW-approved, published by hash; `P1_RENDER` anchored on Anvil with the office source, the intermediate PDF and both builds; `verify_asset.mjs` VERIFIED; served pages equal the receipt and no bundle file. An encrypted OOXML file passes ClamAV and is stopped by the worker (`OFFICE_ENCRYPTED`). Renderer stopped → `RENDERER_OFF` after 3 attempts, images unaffected. Flag off hides published office previews (old key 403), on brings them back.
- Regression on the same image with `PREVIEW_OFFICE_ENABLED=false`: `e2e_preview.py` 84/84 (PDF section on), `e2e_evidence.py` 32/32, `e2e_images.py` 29/29, `e2e_p4.py` 16/16, `e2e_p3.py` 35/35 (ai-service stopped). The 0021 down migration refuses while office rows exist.
- Go: asset-service `./...` green (usecase 86.7 %); web vitest for the preview files 30/30, tsc and eslint clean; mobile `flutter analyze` clean, `flutter test` 822/822. Browser (guest, real stack): the Document tab shows the converted deck with Vietnamese text, the burned-in watermark, the converted-document note; 1280 px light and 390 px dark, no horizontal scroll.

## Decision (Part B: interactive static sites, local only)

| # | Decision |
|---|---|
| B1 | New strategy `site`: the seller picks a folder of the sealed bundle that holds `index.html` and ticks the exact consent text (`site-v1`: "every file in this folder reaches the viewer's browser as is; viewers can copy that code"). asset-worker ships only allowlisted static types (fixed content type per extension), leaves out dotfiles and dot folders, key/cert/secret names and `.map`, strips `sourceMappingURL`, scans every file with ClamAV; caps 2,000 files, 50 MiB, 10 MiB per file (`SITE_LIMIT`, `SITE_EMPTY`, `SITE_INFECTED`). The manifest (path, size, sha256, type, and what was left out and why) is what the seller reviews and what the publish hash and the `P1_RENDER` receipt bind. No secret scan of file contents: names only, the consent covers the rest. |
| B2 | Files live in the private bucket `asset-previews` under `site/<preview>/<attempt>/f/`; a tiny marker `site/<preview>/live/<publication>` says which attempt is live. Revoking (unpublish, disable, delete, a new version) deletes the markers and moves `publication`; no file is copied or re-rendered. |
| B3 | `preview-gateway` (same image as asset-service, stdlib `net/http`, no database, Redis or queue) serves `<label>.<PREVIEW_SITE_DOMAIN>`. The label is base32 of preview id, publication, expiry, a 4-byte random nonce and a 64-bit HMAC-SHA256 tag (58 characters; the nonce, added in D1, gives two sessions opened in the same second two origins); the gateway checks it, then the marker, then reads the object with a MinIO user that can only `GetObject` on `asset-previews/site/*`. GET/HEAD only; a request without `Sec-Fetch-Dest` or opened as a document is 403. Every answer carries a strict CSP (`connect-src 'none'`, `form-action 'none'`, `frame-ancestors` = the Prova origin, fonts/styles/images over https), `nosniff`, `no-referrer`, `noindex`, an empty Permissions-Policy and CORP same-origin; 300-request burst per label. It runs only on the internal `preview` network with MinIO (Caddy joins it in Part C). |
| B4 | Sessions need a sign-in (`POST /assets/:id/previews/:pid/site-session`, 15 minutes); buyers get 30 a day (owner and moderators are not counted); every request is one `preview_views` row with its outcome (`opened`, `refused_quota`, `refused_flag`), no IP. |
| B5 | The web shows a "Chạy thử / Live preview" tab: an iframe with `sandbox="allow-scripts allow-same-origin"` on its own origin (same-origin is that origin, never Prova's), no referrer, no permissions, a countdown, "Open again" for a new session, a Prova-drawn overlay naming the viewer code, the honest limits note and the violation report. Mobile does not show sites (Q8). |
| B6 | `PREVIEW_SITE_ENABLED=false` (default) hides published sites, refuses sessions (`refused_flag`), and makes the gateway answer 404 for everything. |

## Part B evidence (local, 04/12/2026, branch `feature/verified-pe2`)

- Go: `internal/site` 100 %, `cmd/preview-gateway` 94 % (path tricks `..`, `%2e%2e`, `%2f`, `%5c`, NUL, double slash, dotfile, not allowlisted → 404 and no key outside the preview is ever asked for; wrong/old/foreign label 404, expired 403; headers on 200/304/403/404/405/429/500); asset-service `./...` green (usecase 86.8 %); api-gateway route refuses guests.
- `scripts/test-preview-gateway-isolation.sh`: ISOLATED (only MinIO answers; no route to Postgres, Redis, RabbitMQ, asset-service, api-gateway, the renderers, ClamAV, metadata, Internet or DNS; read-only, `cap_drop ALL`, no-new-privileges, 64 pids, 128 MiB, 0.5 CPU, uid 65532; the MinIO user reads `site/*` and cannot list, write, delete or read originals).
- `e2e_site.py` 51/51 on p3e2e: consent required, packaging report, only the 5 allowlisted files in the bucket, no `sourceMappingURL`, receipt VERIFIED, guest 401, quota 429 with `refused_quota`, unpublish/disable kill a label at once, republish gives a new label while the old stays dead, sweep deletes files and markers, flag off/on.
- `uat_web_site.cjs` 25/25 in Chromium with real accounts through the gateway: the site renders in the frame with a Google Fonts face; `fetch`, XHR and WebSocket to another origin blocked with a CSP violation event; form submit, `window.open`, top navigation and a `target=_top` link blocked; the frame cannot read the Prova page; crawl answers only the shipped files (secrets, maps, sources, README 404); overlay names the viewer and lets clicks through; the session URL opened as a page is 403; 1280 px light and 390 px dark without horizontal scroll; the seller sees the shipped and left-out files and the consent dialog keeps Package disabled until ticked.
- Regression on the same image with `PREVIEW_SITE_ENABLED=false`: `e2e_preview.py` 84/84 (PDF section on), `e2e_evidence.py` 32/32, `e2e_images.py` 29/29, `e2e_p4.py` 16/16, `e2e_office.py` 30/30, `e2e_p3.py` 35/35 (ai-service stopped); pdf-renderer and office-renderer still ISOLATED. Found on the way: `e2e_preview.py` relied on an `mc` alias only `e2e_p3.py` sets, lost when MinIO was recreated for the `preview` network; it now sets its own.
- Web vitest 262/262, tsc and eslint clean.

## Decision (Part C: domain and staging)

| # | Decision |
|---|---|
| C1 | Sessions at `<label>.provaspace.me` (R-1), a registrable domain apart from the app's `provaspace.app`. The zone is proxied by Cloudflare: its free Universal SSL covers the apex and first-level names (`*.provaspace.me`, not deeper; Cloudflare docs, 04/12/2026). Origin: a Cloudflare Origin CA certificate for `provaspace.me` + `*.provaspace.me` (ECC, 15 years) with SSL mode Full (strict). Email Address Obfuscation and Rocket Loader stay off for the zone: they rewrite HTML and would change seller files and break the gateway's CSP. The app domain stays DNS-only (ADR-057). Only one environment can own the wildcard record (staging today). |
| C2 | Caddy serves `*.{$PREVIEW_SITE_DOMAIN}` from `infrastructure/docker/caddy/preview-site.caddy`, loaded only through `import /etc/caddy/preview-tls/*.caddy`: the enable step puts a one-line `site.caddy` next to the certificate in `PREVIEW_TLS_DIR`. A deploy before the certificate exists matches nothing and Caddy starts as before. Caddy adds no header to sessions (preview-gateway sets them all). The global log filter redacts the 58-character label from SNI, Host, Origin and Referer. Caddy joins the internal `preview` network; the production compose gives preview-gateway no dev key or MinIO password (empty until `.env` sets them). The app's CSP-Report-Only allows framing `https://*.{$PREVIEW_SITE_DOMAIN}`. |
| C3 | Public Suffix List: a request is drafted for the owner (`docs/runbooks/psl-provaspace-me.md`). Reviewers currently decline private entries below about 3,000 distinct users, so until it lands a cookie set for `provaspace.me` by one session is sent to the others (the gateway never reads cookies; honest limits). |

## Measurements (gate G-A, staging Oracle A1, arm64, 04/12/2026)

office-renderer with the production limits (1 GiB, 0.5 CPU, 64 pids, read-only), one container per document: LibreOffice 26.8.3.1 ready in 0.26–0.30 s; 20-slide PPTX 1.96 s / 56 MiB; 30-page DOCX 2.64 s / 101 MiB; 200k-cell XLSX 2.95 s / 61 MiB; 1M-cell XLSX 7.4 s / 78 MiB; 1,000-slide PPTX 19.5 s / 839 MiB (no OOM kill). Staging api-gateway `/health` P99 during each conversion 1.8–3.2 ms (max 6.7 ms) against 1.3 ms idle. Ruling: pass, limits unchanged.

## Part C evidence (04/12/2026)

- `scripts/check-caddy-log-redaction.sh` with the site block enabled by a run-time self-signed certificate: before the filter the label leaked in `host`, `tls.server_name`, `Origin` and `Referer`; after it, clean (earlier URL redactions unchanged).
- `test/e2e/c2_caddy_tls_check.py` 8/8 on p3e2e: the production Caddyfile and block in front of the stack's preview-gateway over TLS; a real buyer session is 200 `text/html` with the gateway's CSP, `nosniff` and `no-referrer`, Caddy adds no HSTS or `X-Frame-Options`, no `Sec-Fetch-Dest` 403, a dropped file 404, the label never in Caddy's log.
- Production compose rendered with a placeholder `.env`: preview-gateway has no dev key, password, domain or parent origin; Caddy is on `preview` and mounts the block and `PREVIEW_TLS_DIR`.

## Part D evidence (local, 04/12/2026)

- Regression after merging `main`, one suite at a time on p3e2e with the PE-2 image and every PE flag on: 18 suites green (asset, preview 84/84, office 30/30, site 51/51, licenses, cart, admin, billing, escrow 86/86, dispute 177/177, job 165/165, matching and others); asset-service and api-gateway Go tests, web vitest and tsc green.
- Rollback drill: `main`'s image (`8d7d85f9`, the current staging release) on schema 0022 with every PE flag off, renderers and preview-gateway stopped: licenses, cart, images, persona, p3 and p4 suites green; `main` has no preview code, so PE-2 columns and rows are never read. Rollback target is `main`, not the PE-1 image the plan names, because PR #141 carries PE-1 B–E as well.
- k6 marketplace read path (`docs/perf/2026-12-04-pe2.md`): E-5 holds (P99 list and detail within 0.25 ms of `main`, either way).
- preview-gateway, 200 VU for 2 minutes through the proxy: 342 req/s, 0 errors, file P99 20.6 ms; the gateway reaches its 0.5 CPU cap there (ceiling and mitigation in the perf note).
- Finding fixed during the load run: sessions opened in the same second shared one label, so viewers shared an origin and a rate-limit bucket. Labels now carry a 4-byte random nonce and a 64-bit tag under the domain string `prova-site-label-v2` (still 58 characters); `TestLabel_SameInputs_DistinctOrigins`.
- Monitoring: Prometheus job `preview-gateway` (Prometheus joins the internal `preview` network for it) and two panels on the asset-preview dashboard (requests by status, refusals by reason); scrape checked against p3e2e.
