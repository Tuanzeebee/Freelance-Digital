# PE-2: Office document previews + interactive HTML previews: spec and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, inline). The owner wants **no subagents** and a **STOP after every part** for approval. Steps use checkbox (`- [ ]`) syntax.

**Status: APPROVED for Parts A and B (D-23, 04/12/2026).** The owner delegated R-1…R-10 to the recommendations (§3) and asked for no further questions on them. Still asked separately: every Cloudflare/DNS/certificate step, the VPS gate G-A, any staging or production change (Part C), push/PR (reported, never merged by Claude). STOP after every part.

**Goal:** buyers can (1) page through watermarked renders of PPTX/DOCX/XLSX/ODP/ODT/PPT/DOC files inside a bundle, like PDF previews today, and (2) open a seller-enabled, interactive copy of a static HTML/CSS/JS site in an isolated iframe served from the preview domain.

**Architecture:** Office files are converted to PDF by a new isolated sidecar `office-renderer` (LibreOffice headless), then go through the existing PE-1 PDF pipeline unchanged (pdf-renderer → watermark → NSFW moderation → publish by hash → receipt). Interactive sites are packaged by asset-worker from the sealed bundle into `asset-previews`, and served by a new stateless `preview-gateway` (4th entrypoint of the asset-service image) behind Caddy on the separate registrable domain `provaspace.me`, one origin per session, reachable only as an iframe of `provaspace.app`.

**Tech stack:** Go 1.26 (stdlib `net/http` for the gateway, existing minio-go), LibreOffice in its own container image, Caddy 2.10, Cloudflare DNS (free), Next.js 14 web, Flutter mobile (pages viewer only).

**Spec:** this document (§1–§6) is the spec; §7 is the plan. It extends `docs/superpowers/specs/2026-12-01-verified-pe1-design.md`, `docs/planning/verified-marketplace/02-preview-engine-design.md` (P2 + the PPTX row) and ADR-064. Where they differ, this document wins once approved.

---

## 0. Handoff: how to resume in a new chat

Read, in this order: this file → `docs/planning/verified-marketplace/01-decision-log.md` (D-1…D-22) → `docs/decisions/064-evidence-receipts.md` (Part C/D addenda) → `services/asset-service/HANDOVER.md` → `services/asset-service/RUNBOOK.md` → `docs/runbooks/deploy.md` ("PE-1 flags").

| Item | Value |
|---|---|
| Worktree | `D:/Cap2BlockChain/fd-verified` |
| Branch | `feature/verified-pe2` (from `feature/verified-close` 7b5486ec, local only). After PE-1 Parts B–E reach main (see next row), `git merge origin/main` into it (not rebase). |
| PE-1 state | approved (D-22), ADR-064 Accepted. **Checked 03/12 evening: only Part A is on main.** #134 merged into main (15:32), then #135, #136 and #137 were merged into their stacked base branches (`feature/verified-marketplace`, `feature/verified-evidence`, `feature/verified-preview`), not into main. `origin/feature/verified-preview` holds A–E (= `verified-close` + one merge commit); main has no ADR-064 file and no asset migrations 0018–0020. **Needed before any PE-2 code:** one PR `feature/verified-preview` → main (owner opens/approves), then the staging deploy of PE-1 with flags off. #138 (HOLD fix) is on main. PE-1 flags on staging + first Fuji anchor: owner decides later. |
| Ledger | `.superpowers/sdd/2026-12-03-verified-pe2/progress.md` (git-ignored; create with `sdd-workspace`) |
| Next numbers | ADR **065** (check `docs/decisions` on main at start; renumber if taken; ADR-064 itself is still missing on main), asset-service migration **0021**, decision **D-23** |
| Capstone docs | `DocumentVersion4` (untracked, main checkout): DatabaseDesign **Ver1.4** and ArchitectureDesign **Ver1.3** (03/12) already describe the PE-1 tables and previews as "approved, not yet on main"; diagrams in `C4Model_Prova_v1.3.drawio` and `ERD_Prova_v1.4.drawio`. PE-2 changes them again in D2. |

Owner rules (verbatim, standing):
- "Never expose production secrets. Never perform destructive database operations without approval. Never deploy to production without approval. Do not silently change existing business rules."
- "Never execute arbitrary untrusted code directly inside the main application environment. Do not expose Docker socket access to public-facing APIs."
- "Ask for approval before decisions involving significant security risks, additional spending, blockchain contract changes, production data or irreversible actions."
- "Do not modify smart contracts or deploy to staging/production without explicit approval."
- No new dependency without asking. Push/PR only when asked. CLAUDE.md/AGENTS.md lines need owner approval. Never commit private keys or certificates. Local before staging. UI work → invoke `frontend-design` + `impeccable`. Do not restart background jobs killed for low memory unless asked. Reply to the owner in Vietnamese.

Local stack (from PE-1, all known traps):
- Compose: `docker compose -p p3e2e -f docker-compose.yml -f services/asset-service/test/e2e/compose.e2e.yml`, `COMPOSE_PROFILES=worker,chain,ai`. Start Postgres/Redis/RabbitMQ/MinIO/Meilisearch **first and wait**, then the services, then api-gateway (services that start before Postgres resolves exit with `lookup postgres … no such host`).
- Anvil is in-memory: after any restart redeploy AssetRegistry (`services/blockchain-service/internal/contract/testdata/AssetRegistry.bin`, `cast send --create … "constructor(address)" 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` with Anvil's public dev key, network `p3e2e_default`), expected address `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- `pdf-renderer` has its own compose build: re-tag `p3e2e-pdf-renderer:latest` to the rebuilt asset-service image. Same will apply to `preview-gateway`.
- Run p3/p6 with ai-service stopped. Restart api-gateway after recreating services. One E2E suite at a time.
- Go tests: `bash scripts/go-test.sh <svc> ./...` (Docker; host AppControl blocks test binaries). govulncheck inside `golang:1.26-alpine`. gofmt on Windows: `tr -d '\r' < f | gofmt -l`. Python writes CRLF unless `newline=''`.
- Web build: `NEXT_DIST_DIR=.next-<x>` if `.next/trace` is locked; revert `tsconfig.json` and `GeneratedPluginRegistrant.java` after builds.
- After raw SQL on assets, drop `asset:list*` keys in Redis **db 1** (list cache).

## 1. Scope

| In | Out (later phase) |
|---|---|
| Office → watermarked pages: PPTX, DOCX, XLSX, ODP, ODT, PPT, DOC (owner 03/12) | ODS, XLS, RTF, Keynote, Pages; slide notes; animations |
| Interactive preview of static files the seller ships: raw HTML (`index.html` + assets) or a prebuilt folder (`dist/`, `build/`, `out/`) | Prova building anything (`npm install/build`) → PE-3 (needs microVM, D-3); server runtimes → PE-4 |
| Seller opt-in per asset with a source-exposure warning (D-2) | Promising source protection |
| Signed-in viewers only | Guest access to interactive previews |
| Web: seller + buyer UI. Mobile: read-only viewer of published page previews (see R-4) | Interactive previews in the mobile app |
| Local, then `*.provaspace.me` on staging (each step asked) | Production |

Non-goals: no contract change, no change to the asset state machine, listing never requires a preview, no new business service.

## 2. Decisions taken (owner, 03/12/2026, to record as D-23 with the approval)

| # | Decision |
|---|---|
| Q1 | `provaspace.me` is owned; DNS on Cloudflare (free). |
| Q2 | Interactive = static files only (raw HTML or prebuilt folder). Prova never builds or runs a server. |
| Q3 | Office conversion: LibreOffice headless in an isolated sidecar like pdf-renderer; Office → PDF → existing PDF pipeline. New image = dependency to approve (§3 R-6). |
| Q4 | Formats: PPTX, DOCX, XLSX, ODP, ODT, PPT, DOC. |
| Q5 | Interactive previews only for signed-in accounts (quota + access log). |
| Q6 | External resources: pages may load images, fonts, CSS and JS from `https:`; `fetch`/XHR/WebSocket, form submission, popups, downloads and top navigation are blocked. **Limit to state in the UI and ADR: a script can still leak data in the URL of an image/script request; CSP cannot stop that.** |
| Q7 | Interactive watermark: a per-viewer overlay drawn by the parent page over the iframe, not blocking clicks; the UI says it is not protection. |
| Q8 | Mobile: page previews only; no interactive previews in the app. |
| R-1 | Sessions at `<label>.provaspace.me` (first-level wildcard, Cloudflare Universal SSL / Origin CA, $0). |
| R-2 | No moderator pre-approval for site previews; report + moderator disable + access log; revisit if abused. |
| R-3 | Limits as in §3 R-3. |
| R-4 | Mobile read-only page viewer (images, PDF, office) stays in PE-2 as the last task of Part A. |
| R-5 | Office page count = PDF rule `min(5, max(1, floor(pages / 5)))`, no page picker. |
| R-6 | office-renderer image (LibreOffice + bundled fonts) approved; caps from local measurements in A0. |
| R-7 | `.wasm` allowed in sites (`'wasm-unsafe-eval'` in the CSP). |
| R-8 | G-A on the Oracle VPS is **not** run in Part A: it touches the staging host. A0 measures locally (amd64 native, arm64 under emulation for build/function only); G-A on the VPS is asked together with the staging step in Part C. |
| R-9 | New private bucket `asset-previews` (one bucket per trust boundary). |
| R-10 | Migration 0021 adds `preview_views.outcome`. |

## 3. Open questions (resolved 04/12/2026 by D-23: every recommendation taken, R-8 as in §2)

| # | Question | Recommendation |
|---|---|---|
| R-1 | **Certificate for the per-session wildcard.** Cloudflare's free Universal SSL covers `provaspace.me` and `*.provaspace.me` only, not a second level like `*.preview.provaspace.me` (needs Advanced Certificate Manager, paid; verify against current Cloudflare docs in C1). Options: (a) sessions at `<label>.provaspace.me` (first level, $0; `provaspace.me` is already the untrusted boundary, D-13), (b) keep `<label>.preview.provaspace.me` with ACM (monthly cost), (c) DNS-only + Let's Encrypt wildcard via DNS-01 (needs a custom Caddy build with the Cloudflare DNS plugin and an API token on the server). | (a) |
| R-2 | Does a site preview need a moderator's approval before its first publish? (Today previews auto-publish after NSFW checks; HTML cannot be machine-moderated.) | No pre-approval; report + moderator disable + access log; revisit if abused |
| R-3 | Limits: site ≤ 50 MiB and ≤ 2,000 files, one file ≤ 10 MiB; sessions ≤ 30/day per viewer, 15 min each; office source ≤ 20 MiB, intermediate PDF ≤ 10 MiB (pdf-renderer's limit). | as listed |
| R-4 | **Correction:** the mobile app shows no PE-1 preview today (not even PDF pages). Q8 therefore means building a read-only viewer of published page previews (images, PDF, office) on the mobile asset page. Keep it in PE-2, or drop mobile? | Keep, as the last task of Part A |
| R-5 | Office page count: same rule as PDF, `min(5, max(1, floor(pages / 5)))`, no page picker? | Same rule |
| R-6 | Approve the new image: LibreOffice (MPL-2.0) + fonts (Noto Sans/Serif incl. Vietnamese, Liberation, Carlito, Caladea; OFL/Apache) in `infrastructure/docker/office-renderer/`, monthly bump like PDFium. Resource cap to measure in gate G-A (starting point 1 GiB, 1 CPU, 64 pids). | Approve, with G-A |
| R-7 | Allow `.wasm` in sites (some templates need it; CSP then needs `'wasm-unsafe-eval'`)? | Yes |
| R-8 | G-A on the VPS (like G0 of Part D): run the office-renderer image on the Oracle A1 for one session over SSH, measure, remove. | Ask at A0 |
| R-9 | **Correction (schema check 03/12):** there is no `asset-previews` bucket. PE-1 stores preview objects in `asset-media` under `previews/{preview}/{attempt}/` (`preview_job.go`, `cfg.BucketMedia`); `minio-init` creates only the ten buckets in DB Design Ver1.4 Table 162. Options for sites: (a) new private bucket `asset-previews` (add to `minio-init`, prod compose and the deploy runbook), so the gateway's read-only user sees nothing else; (b) prefix `site/` in `asset-media` with a policy limited to that prefix. | (a): one bucket per trust boundary |
| R-10 | **Correction:** `preview_views` today has `id, preview_id, account_id, guest_session, viewed_at` (migration 0019) and no `outcome`. B3 writes "account, preview, time, outcome". Either 0021 adds `outcome TEXT NOT NULL DEFAULT 'opened' CHECK (outcome IN ('opened','refused_quota','refused_flag'))`, or B3 logs only successful sessions. The daily quota can be counted with a join on `asset_previews.strategy = 'site'`, so no `kind` column is needed. | Add `outcome` in 0021 |

## 4. Design

### 4.1 Office previews (Part A)

**Strategy** `office` (new value; `CHECK` in migration 0021). Detection in `DetectOptions` by extension: `.pptx .docx .xlsx .odp .odt .ppt .doc` (limit `MaxOfficeBytes`, R-3). The worker confirms the type from bytes before converting: OOXML = zip with `[Content_Types].xml` and a `ppt/`, `word/` or `xl/` part; ODF = zip whose first entry is `mimetype` with an `application/vnd.oasis.opendocument.*` value; legacy = OLE2 magic `D0 CF 11 E0 A1 B1 1A E1`. Zip containers get the same member/ratio caps as bundles (`readMember`, total uncompressed ≤ 200 MiB, ratio ≤ 100). Anything else → `OFFICE_CORRUPT`.

**Pipeline** (asset-worker, `preview_job.go`):
```text
render(office preview)
  read member (cap) → confirm type
  POST office-renderer /convert (bytes on the body, nothing else)  ── busy/unreachable: same waits as pdf (2 s, 8 s), queue, RENDERER_OFF at the 3rd attempt
  check answer: %PDF- magic, size ≤ MaxPDFBytes, else OFFICE_LIMIT
  → existing pdf path (pdf-renderer, re-decode JPEG, watermark, NSFW, publish by hash)
  P1_RENDER receipt: source sha256 of the office file, sha256 of the intermediate PDF, renderer builds (office-renderer LibreOffice version, pdf-renderer build)
```
Error codes (closed set, add to `previewFailureCodes`): `OFFICE_CORRUPT`, `OFFICE_ENCRYPTED`, `OFFICE_LIMIT` (size, pages, time); `RENDERER_OFF` reused.

**office-renderer** (`cmd/office-renderer` Go wrapper + its own image, because LibreOffice cannot live in the distroless asset image):
- Container: no environment but its own, `read_only`, tmpfs `/work` (512 MiB), `cap_drop: ALL`, `no-new-privileges`, `pids_limit`, `mem_limit`, `cpus` from G-A, uid 65532, only on the internal `render` network (shared with asset-worker; no route to DB, broker, storage, Internet, DNS).
- One document at a time (busy → 429, worker waits like pdf). Each document: fresh temp dir, fresh LibreOffice profile (`-env:UserInstallation=file:///work/<rand>`), child in its own process group with an empty environment, `soffice --headless --norestore --nolockcheck --nodefault --convert-to pdf`, hard kill of the group at 60 s, temp dir removed afterwards.
- Hardening in the generated profile (`registrymodifications.xcu`): macro security "very high" and macros disabled, Java off, links never updated, no remote content; plus no network at all. Tests prove behaviour with fixtures, not settings (§6).
- Fonts bundled so Vietnamese renders; the buyer UI says "Prova đã chuyển đổi; font và bố cục có thể khác bản gốc".

**Flags:** `PREVIEW_OFFICE_ENABLED` (default false; needs `PREVIEW_ENABLED` and `PREVIEW_PDF_ENABLED`). Off: like PDF (D5 of Part D): published office previews hidden at once, not offered, queued ones fail `RENDERER_OFF`.

**UI:** seller `PreviewManager.tsx` offers "Tài liệu văn phòng / Office document" with the file picker (one file); buyer `AssetPages.tsx` shows the pages in the existing "Tài liệu / Document" tab with the conversion note. Mobile (R-4): read-only pages viewer on the asset detail screen, using the same session API (15-minute keys).

### 4.2 Interactive HTML previews (Part B)

**Strategy** `site` (new value). Candidates = directories in the stored tree that contain `index.html` at their top (`/`, `dist/`, `build/`, `out/`, `public/`, any), at most 48 listed. The seller picks one root and must tick an opt-in naming the consequence: "Mọi file trong thư mục này sẽ được gửi nguyên vẹn tới trình duyệt người xem; người xem có thể sao chép mã nguồn đó." Stored: `consent_version`, `consent_at`, `site_root`.

**Packaging** (asset-worker, no execution): copy files under the root from the sealed bundle to `asset-previews/site/<preview_id>/<publication>/…` (bucket to be created, see R-9) with
- extension allowlist and a fixed content type per extension (never sniffed): html, htm, css, js, mjs, json, txt, xml, svg, png, jpg, jpeg, gif, webp, avif, ico, woff, woff2, ttf, otf, mp4, webm, mp3, wasm (R-7);
- dropped and reported to the seller: `*.map`, `.env*`, `*.pem`, `*.key`, `id_rsa*`, dotfiles, files matching the existing secret patterns, anything outside the allowlist; `//# sourceMappingURL=` lines removed from js/css;
- caps from R-3; normalised names (existing `NormalizeEntry`); ClamAV on every file (existing scanner);
- a manifest (path, size, sha256, content type) whose hash goes into the publish receipt.
No NSFW pass on HTML (R-2); images inside the site are not machine-moderated either: stated in the moderator runbook.

**Session API** (asset-service, behind the gateway, signed-in only):
`POST /api/v1/assets/:id/previews/:pid/site-session` → `{url, expires_at}`. Checks flag, published, consent present, viewer quota (R-3), writes a `preview_views` row (account, preview, time, outcome), returns
`https://<label>.<PREVIEW_SITE_DOMAIN>/` with `label = base32lower(preview_id[16] ‖ publication[4] ‖ exp[4] ‖ HMAC-SHA256(key, …)[:12])` = 58 characters (DNS limit 63). *Amended in D1 (ledger): `… ‖ exp[4] ‖ nonce[4] ‖ HMAC[:8]`, same 58 characters, because sessions of one preview opened in the same second shared a label.* `publication` changes on every publish, so unpublish/republish kills old labels (the Part C lesson). Owner and moderators get sessions for unpublished READY sites.

**preview-gateway** (`cmd/preview-gateway`, stdlib `net/http`, no Fiber):
- Env: `PREVIEW_SITE_KEY` (HMAC, shared only with asset-service), a MinIO user **read-only on `asset-previews/site/*`**, `PREVIEW_PARENT_ORIGIN` (`https://provaspace.app`), `PREVIEW_SITE_DOMAIN`. No DB, Redis, queue, KEK, receipt key.
- Network: its own `preview` network with Caddy and MinIO only.
- Request handling: Host → label → verify HMAC (constant time) and expiry → GET/HEAD only (else 405) → refuse when `Sec-Fetch-Dest` is `document` or missing (iframe only) → clean path (reject `..`, `%2e`, backslash, NUL, double slash; `/` and directories → `index.html`) → stream the object with its stored content type; unknown → 404. Per-label token bucket against hammering.
- Response headers on every answer:
  `Content-Security-Policy: default-src 'self' https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; media-src 'self' blob: https:; connect-src 'self'; form-action 'none'; frame-ancestors <PREVIEW_PARENT_ORIGIN>; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'self'`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `Permissions-Policy` denying camera, microphone, geolocation, payment, usb, serial, bluetooth, `Cache-Control: private, max-age=300`, no `Set-Cookie`, no `Server`.
- Parent iframe (web): `sandbox="allow-scripts allow-same-origin"` (same-origin = the session's own origin only), no `allow-top-navigation`, `allow-popups`, `allow-downloads`, `allow-modals`, `allow-forms`; `referrerpolicy="no-referrer"`; `allow=""`; overlay "Bản chạy thử do seller cung cấp · đừng nhập mật khẩu · <mã người xem>" above it, pointer-events none; session timer; on expiry "Phiên đã hết, mở lại" (new label = reload, no silent renewal).
- Revocation: disable or unpublish deletes the objects and bumps `publication`, so every label stops at once. Report: link to the existing asset violation report (`POST /assets/:asset_id/reports`, dispute-service) with the preview named in the text; moderators disable through the existing `POST /api/v1/moderation/assets/:id/previews/:pid/disable`.
- Flags: `PREVIEW_SITE_ENABLED` (asset-service, asset-worker, web), off by default: routes 404, published sites hidden, sessions refused, gateway answers 404.

**Honest limits** (ADR-065 and the buyer/seller UI): the shipped files reach the viewer's browser in full; watermark overlay and limits stop no screenshot, recording or copying; a script can send data out through image/script URLs; cookies a page sets for the parent domain are visible to other sessions until the domain is on the Public Suffix List (the gateway never reads cookies).

### 4.3 Domain (Part C)

Per R-1. With (a): Cloudflare proxied wildcard `*.provaspace.me` → the VPS; Cloudflare Origin CA certificate for `*.provaspace.me` (key only on the server under `/opt/fdasmart/<env>/`, never in git); Caddy site block `*.{$PREVIEW_SITE_DOMAIN}` with `tls <cert> <key>`, `reverse_proxy preview-gateway:8096` (pick a port no service uses), the same `log default` redaction filter (labels are bearer secrets: add the host label to the filter). Main domain stays DNS-only (ADR-057). Submit `provaspace.me` to the Public Suffix List (owner action; takes weeks; until then the cookie limit above applies). Every Cloudflare or staging change is asked separately.

### 4.4 Data and API

Migration `0021_preview_office_site` (additive; down drops the columns and restores the CHECK):
`asset_previews` CHECK strategy in (`images`,`workflow`,`pdf`,`office`,`site`); columns `site_root TEXT`, `consent_version TEXT`, `consent_at TIMESTAMPTZ`, `publication INT NOT NULL DEFAULT 0`, `manifest_hash CHAR(64)`; `preview_views.outcome` per R-10; `admin_read` view updated if it lists strategies (today no `admin_read` view covers previews). The down migration must refuse while `office`/`site` rows exist (same pattern as 0018).

| Route | Who |
|---|---|
| existing `POST /assets/:id/previews` with `strategy=office` (`source_path`) or `strategy=site` (`site_root`, `consent_version`) | owner |
| `POST /assets/:id/previews/:pid/site-session` → `{url, expires_at}` | signed-in (R-3 quota); owner/moderator for unpublished |
| existing session/pages routes serve office pages unchanged | as today |
| existing moderator disable | moderator |

MCP allowlist unchanged (guard test stays). x402 untouched.

### 4.5 Operations

Metrics: `asset_preview_failures_total` gains `strategy=office|site` and the new codes; gateway `preview_gateway_requests_total{code}` and `preview_gateway_refused_total{reason}` (closed sets) on its own `/metrics` on the `preview` network only; dashboard `asset-preview.json` gets two panels. RUNBOOK: office-renderer and preview-gateway rows, playbooks (renderer stuck, abusive site → disable, rotate `PREVIEW_SITE_KEY`). `docs/runbooks/deploy.md`: flags table + enable order `PREVIEW_OFFICE_ENABLED` → `PREVIEW_SITE_ENABLED`.

## 5. Global constraints

- Default off: `PREVIEW_OFFICE_ENABLED=false`, `PREVIEW_SITE_ENABLED=false`. Rolling back the image must be enough; migration 0021 additive.
- No seller code runs on Prova's side. LibreOffice parses untrusted files only inside office-renderer; nothing else changes isolation.
- No cookie, credential, session token or Prova data on `provaspace.me`; the gateway holds only its HMAC key and a read-only storage user.
- No new Go module dependency (gateway: stdlib + existing minio-go). New container image for LibreOffice only after R-6.
- Error wrapping, layers, test names and coverage per CLAUDE.md (usecase ≥ 80 %).
- UI copy Vietnamese + English, states what is checked and what is not (PE-1 rule).

## 6. Review focus (each line gets a test in its task)

1. Hostile office files: macro that writes a file or opens a URL, external linked image, encrypted, zip bomb, 1,000-slide deck, 1M-cell XLSX, corrupt OLE → right code, no child left, parent healthy (A1).
2. Gateway path and label tampering: `..`, `%2e%2e`, `%5c`, NUL, overlong label, wrong HMAC, expired, other preview's publication → 404/403, never another object (B2).
3. Top-level open of a session URL, missing `Sec-Fetch-Dest`, POST/PUT → refused; headers present on every status including 404 (B2).
4. Republish/disable kills old labels at once; objects deleted (B1/B2).
5. Served bytes: office previews never equal any source file; for sites only the allowlisted files, no `.map`, no secrets (B1, crawl test in B5).

## 7. Plan

Execution: native, inline, TDD per task, ledger per task, `task-done`, **STOP at the end of each part** with a report (changes, tests, rulings, residual risks) and wait.

### Part A: Office documents

- [x] **A0 Gate and approvals.** Ask R-1…R-10 (one round), record D-23, update §2. Build the office-renderer image locally (arm64 + amd64), measure on the dev box (cold start, 20-slide PPTX, 30-page DOCX, heavy XLSX: time, peak RSS, image size). G-A on the VPS only after the owner's OK (R-8): same measurements + gateway `/health` P99 during; owner rules pass/fail. Expected: numbers in the ledger and ADR-065 draft.
- [x] **A1 `cmd/office-renderer` + image + isolation.** Files: `services/asset-service/cmd/office-renderer/{main,server,child}.go` + tests, `infrastructure/docker/office-renderer/Dockerfile`, compose service `office-renderer` (profiles worker/full, `render` network, limits from A0), `docker-compose.images.yml` entry, `scripts/test-office-renderer-isolation.sh` (copy of the pdf one). Tests first: fixtures for every Review Focus line 1 item + one valid file per format; deadline kill leaves no process; empty child env; 20 hostile files in a row keep the server healthy. Expected: isolation script ISOLATED.
- [x] **A2 Worker strategy.** Files: `internal/entity/preview.go` (strategy, limits, codes), `internal/usecase/preview_paths.go` (detection), `preview_job.go` (office path → pdf path), `internal/officeclient/` (like `pdfclient`), migration 0021 (office part), `metrics` closed sets, receipt fields. Tests: detection table (one row per format + spoofed extension), magic confirmation, renderer busy/off waits, `OFFICE_*` codes counted, receipt carries both hashes, flag off hides. Usecase coverage ≥ 80 %.
- [x] **A3 Web + mobile.** Invoke `frontend-design` + `impeccable`. Web: seller picker, buyer Document tab note; vitest. Mobile (if R-4 keeps it): pages viewer on asset detail (images/pdf/office), `flutter analyze` + tests; Play build shows the same read-only pages.
- [x] **A4 E2E + regression.** `test/e2e/e2e_office.py`: one fixture per format → READY pages, watermark, moderation, receipt verifies with `scripts/verify_asset.mjs`; hostile fixtures fail with codes; renderer stopped → `RENDERER_OFF` while images still work; flag off/on. Regression with the flag off on the new image: preview, evidence, images, p3, p4. Update ADR-065 (Proposed), HANDOVER, RUNBOOK. **STOP A.**

### Part B: Interactive HTML (local only)

- [x] **B1 Packaging.** Migration 0021 (site part, if not merged with A), `site` detection (index.html roots), consent fields, `preview_job.go` site path (allowlist, drops, sourceMappingURL strip, ClamAV, manifest, `publication`), publish receipt with manifest hash. Tests: Review Focus 4 and 5, caps, dropped-file report.
- [x] **B2 `cmd/preview-gateway`.** Label codec (`internal/sitelabel`, shared by asset-service and gateway), handler, headers, token bucket, metrics; compose service on a new `preview` network with Caddy and MinIO; MinIO read-only user + policy in `minio-init`; `scripts/test-preview-gateway-isolation.sh` (reaches only MinIO; no Postgres, Redis, RabbitMQ, asset-service, metadata IP, Internet). Tests: Review Focus 2 and 3, every header on 200/304/403/404/405.
- [x] **B3 Session API.** Route, quota, `preview_views` row, owner/moderator access, flag off. Local origin for tests: `*.preview.localhost` (resolves to 127.0.0.1 in browsers) through the local Caddy or straight to the gateway port. Handler tests + gateway E2E with a real label.
- [x] **B4 Web.** Invoke `frontend-design` + `impeccable`. Seller: root picker, consent dialog with the exact text, dropped-files list, publish. Buyer: "Chạy thử / Live preview" tab: iframe with the sandbox attributes, overlay, timer, reopen, report link, the honest-limits note. Vitest for attributes and copy.
- [x] **B5 E2E.** `test/e2e/e2e_site.py` (consent required, packaging report, session needs login, quota, headers, refusal cases, disable and republish kill labels, flag off) + Playwright UAT `uat_web_site.cjs`: page renders in the iframe with a CDN font; `fetch('https://example.com')` blocked (CSP violation event), form submit blocked, `window.open` blocked, `top.location` blocked, overlay visible; crawl test (Review Focus 5). Regression as A4. **STOP B.**

### Part C: Domain and staging (every external step asked separately)

- [x] **C1** Confirm R-1 against current Cloudflare docs; write the exact DNS/cert steps; owner performs or approves each (wildcard record, Origin CA cert, cert files on the server).
- [x] **C2** Caddy site block + log filter for labels (extend `scripts/check-caddy-log-redaction.sh`), prod compose services (`office-renderer`, `preview-gateway`, networks), `deploy.md` steps. Local check with a self-signed cert.
- [ ] **C3** Owner submits `provaspace.me` to the Public Suffix List (record the PR link). *Draft ready: `docs/runbooks/psl-provaspace-me.md` (04/12); waiting for the owner to open it.*
- [ ] **C4** Ask: staging deploy with both flags off. **C5** Ask separately: enable `PREVIEW_OFFICE_ENABLED`, then `PREVIEW_SITE_ENABLED`, on staging; smoke test from a real browser. **STOP C.** *04/12: staging `.env` has the PE-2 secrets, flags off; deploy waits for the web and ai-service arm64 images and the Origin CA certificate.*

### Part D: Close

- [x] **D1** Full regression one suite at a time (as PE-1 Part E), rollback drill (PE-1 image on schema 0021, flags off), k6 A/B of the marketplace read path (E-5 rule) plus a gateway load run (static file P99, 200 VU).
- [x] **D2** Docs: ADR-065 (Accepted only at STOP D), RUNBOOK, deploy runbook, HANDOVER, decision log, the CLAUDE.md/AGENTS.md line (owner approval), dashboard panels, `graphify update .`. Capstone docs as new versions next to the old files (never overwrite): DatabaseDesign Ver1.5 (migration 0021, `asset_previews` strategies, `preview_views.outcome`, bucket of R-9; regenerate ERD Figure 6 in `ERD_Prova_v1.4.drawio` → v1.5), ArchitectureDesign Ver1.4 (containers `office-renderer` and `preview-gateway` in Table 34 and on C4 level 2, the `provaspace.me` origin in the security view, risks for LibreOffice parsing and served seller scripts). Final self-review (no subagent) with §6. **STOP D**: ask push/PR, staging, flags separately. *STOP C and STOP D approved 05/12 (D-26); PR #141 merged (438c1d5d).*

Rollback: flags off hide everything at once; image rollback without a down migration; deleting the `site/` prefix removes every served site.
