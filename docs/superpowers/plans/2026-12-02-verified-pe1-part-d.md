# PE-1 Part D: PDF preview: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session; the owner does not want subagents). Steps use checkbox (`- [ ]`) syntax.
>
> **Status: DRAFT, not approved.** Needs the owner's decisions D-18 (below) first. Task D0 (G0 on the VPS) runs only after S-7 is confirmed; Tasks D1–D4 only after G0 passes and S-5/S-6 are confirmed. G0 fails ⇒ Part D is closed and alternatives are reported. This file replaces Tasks 17–19 of `2026-12-01-verified-pe1.md`. Part E stays unapproved.

**Goal:** A seller turns one PDF inside the sealed bundle into a few watermarked, moderated page images, reviews them and publishes them like an image preview; the PDF is parsed only inside an isolated, secret-less renderer that cannot reach anything else.

**Architecture:** a third binary `pdf-renderer` in the asset-service image runs as its own container on an `internal: true` network shared only with asset-worker. Its parent process serves `POST /render`, one document at a time, and runs each document in a child process (PDFium compiled to WASM via go-pdfium + wazero, empty filesystem, memory cap, deadline) that exits afterwards. asset-worker sends the PDF bytes, treats the answer as untrusted, re-encodes every page with the existing watermark code and feeds the pages into the Part C pipeline unchanged (NSFW moderation, seller review, publish by hash, `P1_RENDER`, 15-minute keys).

**Tech Stack:** Go 1.26 (`go 1.26.0` directive in asset-service), `github.com/klippa-app/go-pdfium` v1.21.5 (`webassembly`), `github.com/tetratelabs/wazero` v1.12.0, existing `go-imaging`, Fiber v2, Next.js 14. **Two new Go dependencies (S-6), nothing else.**

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §4 (flags), §8 (`pdf` row, error codes), §9 (all), §12 (PDF), §13, §14 S-5…S-7. Part C plan: `2026-12-02-verified-pe1-part-c.md` (same pipeline).

## D-18: decisions needed from the owner

| # | Decision | Recommendation |
|---|---|---|
| D18-1 | Approve Part C at STOP C, including the hardening (`aa51e82f..b2ab9002`) | yes |
| D18-2 (S-7) | Run G0 once on the Oracle VPS (Task D0): a 12 MB probe binary and 13 fixture files in `/tmp`, under `systemd-run` with 768 MB, half a CPU and no network, about two minutes, at a quiet time; files removed after. No container, config or app on staging changes | yes; you pick the time |
| D18-3 (S-5) | `pdf-renderer` as a secret-less sidecar called directly by asset-worker over an internal network (like ClamAV) | yes |
| D18-4 (S-6) | asset-service `go` 1.25.0 → 1.26.0, add go-pdfium v1.21.5 + wazero v1.12.0 (MIT / Apache-2.0, NOTICE file) | yes, after G0 |
| D18-5 | Which pages: the first `min(5, max(1, floor(20 % of page_count)))` pages (spec §9.5), the seller reviews them all before publishing; no page picker | yes (a picker can come later) |
| D18-6 | Buyers see a PDF preview in its own tab "Tài liệu / Document" next to "Pages" and "Workflow" | yes |
| D18-7 | Renderer metrics (`cpu_ms`, `peak_rss_kb`, `wall_ms`, pages) go to the asset-worker log only, no DB column | yes |
| D18-8 | `PREVIEW_PDF_ENABLED=false` (default) hides PDF previews already published, refuses new ones and makes the worker fail queued ones `RENDERER_OFF`; images and workflow untouched | yes (rollback hides at once, spec §13) |

## Global Constraints

- Everything from the Part C plan's Global Constraints still holds (no change outside asset-service, web and the compose files; no deploy, no Fuji, no staging change except Task D0's probe; commits per task with the trailer; push only when asked).
- New dependencies: exactly go-pdfium v1.21.5 and wazero v1.12.0 (plus what `go mod tidy` pulls for them). `go list -deps ./cmd/pdf-renderer` must not contain `google.golang.org/grpc`, `hashicorp/go-plugin`, `wago`, `wazy` (spec §9.2).
- Only `cmd/pdf-renderer` imports go-pdfium or wazero. asset-service and asset-worker binaries must not link them (`go list -deps . ./cmd/asset-worker` shows neither).
- `wazero.NewFSConfig()` with no mounts, always. Never the library default (spec §9.4 finding).
- WASM memory cap 192 MiB; `GOMEMLIMIT=150MiB`, `GOGC=50` in the child; 20 s per document; one document at a time; second request 503.
- Container: no secrets and no env except `PDF_*` settings, read-only root, tmpfs `/cache`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `pids_limit: 64`, user nonroot (distroless), `mem_limit: 768m`, `cpus: 0.5`, network `render` only (`internal: true`).
- Request body ≤ 10 MiB (`application/pdf`); answer ≤ 5 pages, each JPEG ≤ `imaging.MaxBytes`, JSON ≤ 16 MiB.
- `PREVIEW_PDF_ENABLED` default `false` in `docker-compose.yml`, `docker-compose.prod.yml`, `.env.production.example`; it only matters when `PREVIEW_ENABLED=true`.
- Error codes (already in web `lib/previews.ts`): `PDF_ENCRYPTED`, `PDF_CORRUPT`, `PDF_LIMIT`, `RENDERER_OFF`.

## Review Focus

1. A PDF that opens but has 0 pages, or the renderer returns fewer pages than asked → `PDF_CORRUPT` for 0, otherwise publish what came back (no crash, no empty READY). Test in D3.
2. The renderer is busy (503) because a second asset-worker sent a document → retried, not failed. Test in D3.
3. A new bundle version is sealed while a PDF renders → the attempt fence drops the stale pages (`lostClaim`), same as images. Test in D3.
4. One asset has both an image preview and a PDF preview published → both served, each with its own keys; unpublishing one leaves the other. Test in D3.
5. The flag is switched off while a PDF preview is published → guests stop seeing it at once and old keys stop working. Test in D3.

---

### Task D0: G0 gate (only after D18-2)

**Files:** Modify `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §9.6 (numbers); nothing else in the repo.

- [ ] **Step 1:** build the probe outside the repo as `docs/planning/verified-marketplace/pdf-probe/README.md` says, `GOOS=linux GOARCH=arm64`, and the fixtures with `mkpdf.py`. Record the binary's sha256.
- [ ] **Step 2:** on the VPS, at the agreed time: copy to `/tmp/g0/`; sample the gateway: 300 × `curl -s -o /dev/null -w '%{time_total}\n' http://127.0.0.1:<gateway port>/health` before; then run under `systemd-run --scope -p MemoryMax=768M -p CPUQuota=50% -p PrivateNetwork=yes`: cold init (empty `CACHE` dir), warm init, 5-page deck (`ok_text.pdf` ×13 pages), every hostile fixture; sample the gateway again during the runs.
- [ ] **Step 3:** `rm -rf /tmp/g0` and check that nothing is left; write the numbers into §9.6.
- [ ] **Step 4:** pass = warm init ≤ 0.5 s, 5-page deck ≤ 8 s, cold init ≤ 30 s, peak ≤ 700 MB, gateway P99 during ≤ 1.1 × before. Fail ⇒ stop, report alternatives, close Part D. Commit `docs(spec): record G0 on the VPS`.

### Task D1: `pdf-renderer` binary

**Files:**
- Create: `services/asset-service/cmd/pdf-renderer/main.go` (modes `serve` default, `child`), `server.go`, `child.go`, `cache.go`, `server_test.go`, `child_test.go`, `fixtures_test.go` (Go port of `mkpdf.py`: the 13 fixtures built in `t.TempDir()`, no binary files in git), `services/asset-service/NOTICE`.
- Modify: `services/asset-service/go.mod`/`go.sum` (`go 1.26.0`, two deps), `services/asset-service/Dockerfile` (third binary `/pdf-renderer`), `docs/decisions/003-*.md` (one addendum line: directive raised because go-pdfium ≥ 1.20 needs it).

**Interfaces:**
- Produces (HTTP, spec §9.5): `POST /render?pages=N&width=1240` body PDF → `200 {"pages":[{"n":1,"w":1240,"h":1754,"jpeg":"<base64>"}],"page_count":13,"renderer":{"name":"pdfium-wasm","build":"go-pdfium v1.21.5"},"metrics":{"cpu_ms":…,"peak_rss_kb":…,"wall_ms":…}}`; `422 {"code":"PDF_ENCRYPTED"|"PDF_CORRUPT"|"PDF_LIMIT"}`; `503` busy; `413` body > 10 MiB; `GET /health` 200 after the cache is ready. `N` is a cap 1..5; the child renders the first `min(N, pdfPages(page_count))` pages, `pdfPages(c) = min(5, max(1, c/5))` (spec §9.5: 20 %, at least 1, at most 5).
- Child: `pdf-renderer child <pages> <width>`, PDF on stdin, the same JSON on stdout, exit 3 encrypted, 4 corrupt; any other exit, signal or deadline ⇒ `PDF_LIMIT`. Started with `cmd.Env = []string{"GOMEMLIMIT=150MiB", "GOGC=50", "PDF_CACHE_DIR=/cache/wasm"}` only.
- Cache: at start the parent fills `/cache/wasm` once (one throwaway init), writes `manifest.sha256` (path + sha256 of every file) and checks it before each child; mismatch ⇒ the request is 503 and the cache is rebuilt.

- [ ] **Step 1: failing tests** (`bash scripts/go-test.sh asset-service ./cmd/pdf-renderer/...`):
  - `TestChild_HostFilesystem_NotReachable`: a PDF fixture whose `/F` file spec names an existing host path, plus a direct `OpenDocument{FilePath: "/etc/hostname"}` call through the child's config → both fail.
  - `TestRender_Fixtures`: table `ok_text → 200, 5 pages`, `many_pages → 200, 5 pages in < 2 s`, `huge_box → 200`, `js_action → 200`, `encrypted → 422 PDF_ENCRYPTED`, `corrupt`/`truncated`/`not_pdf → 422 PDF_CORRUPT`, `flate_bomb`/`many_ops`/`recursive`/`billion_laughs`/`image_bomb → 422 PDF_LIMIT` within 20 s.
  - `TestPDFPages_Min5And20Percent`: `1→1, 9→1, 10→2, 13→2, 25→5, 20000→5`.
  - `TestServer_SecondRequest_503`, `TestServer_BodyOver10MiB_413`.
  - `TestServer_Deadline_KillsChild_ParentAlive` (deadline set to 1 s for the test, child gone: no process left).
  - `TestServer_20HostileInARow_StillHealthy` (`/health` 200 and `ok_text` renders after).
  - `TestCache_Tampered_Refused` (flip one byte → 503, next request after rebuild 200).
  - `TestChild_EnvHasNoSecrets` (child env equals exactly the three entries, whatever the parent has).
- [ ] **Step 2:** run, see them fail (no package).
- [ ] **Step 3:** implement; the child renders with `RenderPageInPixels` at width 1240 and the page's aspect ratio (height capped at 1754 × 2), encodes JPEG q85 with stdlib `image/jpeg`.
- [ ] **Step 4:** tests pass, also inside `docker run --memory 768m --cpus 0.5` on the built image (`go test` is in the builder stage only: run the test binary built with `go test -c` in that container).
- [ ] **Step 5:** `go list -deps` checks from Global Constraints; `govulncheck ./...` (latest 1.26 patch) 0 reachable; NOTICE lists PDFium, FreeType, libjpeg-turbo, OpenJPEG, lcms2, zlib, wazero, go-pdfium, go-commons-pool. Commit `feat(asset-service): add isolated pdf-renderer`.

### Task D2: container and isolation

**Files:**
- Modify: `docker-compose.yml` (service `pdf-renderer`: same image, `entrypoint: ["/pdf-renderer"]`, profiles `worker`, `full`; top-level `networks: {default: {}, render: {internal: true}}`; asset-worker joins `default` + `render`), `docker-compose.prod.yml` (limits and hardening from Global Constraints), `docker-compose.images.yml` (image reuse with `build: !reset null`), `.env.production.example` (`PREVIEW_PDF_ENABLED=false`).
- Create: `scripts/test-pdf-renderer-isolation.sh`.

- [ ] **Step 1: failing check:** the script runs `docker exec` probes from inside `pdf-renderer` (the image is distroless, so it starts a throwaway `busybox` with `--network container:<pdf-renderer>` for the network probes): TCP to `postgres:5432`, `redis:6379`, `minio:9000`, `rabbitmq:5672`, `169.254.169.254:80`, `1.1.1.1:443` and a DNS lookup of `example.com` must all fail; writing `/x` must fail; `CapEff` of PID 1 must be `0000000000000000`; `NoNewPrivs: 1`; `asset-worker` → `http://pdf-renderer:8090/health` must succeed. Exit 1 on any miss. Fails now (no service).
- [ ] **Step 2:** add the services and networks; `docker compose config` valid for all three files.
- [ ] **Step 3:** script green on the p3e2e stack. Commit `feat(infra): run pdf-renderer on an internal network`.

### Task D3: PDF strategy in asset-service

**Files:**
- Create: `services/asset-service/migrations/0020_preview_pdf.{up,down}.sql` (strategy CHECK adds `'pdf'`; column `renderer_build TEXT NOT NULL DEFAULT ''`; down refused while a `pdf` row exists), `internal/pdfclient/client.go` + `client_test.go`.
- Modify: `internal/entity/preview.go` (`PreviewPDF = "pdf"`, `MaxPDFBytes = 10 << 20`, error codes `PDF_ENCRYPTED`, `PDF_CORRUPT`, `PDF_LIMIT`, `RENDERER_OFF`), `internal/config/config.go` (`PreviewPDFEnabled` from `PREVIEW_PDF_ENABLED`, `PDFRendererURL` default `http://pdf-renderer:8090`), `internal/usecase/preview_paths.go` (`DetectOptions` offers `pdf` for `.pdf` entries ≤ `MaxPDFBytes`, only when PDF is enabled), `preview_usecase.go` (`Create` for `pdf` like workflow: one `source_path`, straight to `QUEUED`), `preview_job.go` (`renderPDF`, page storing shared with images), `preview_serving.go` (flag off hides `pdf` in `List`, `Session`, `Page`), `evidence_usecase.go` (`P1_RENDER.renderer` for pdf = `{Name: "pdf-renderer/pdfium-wasm", Build: p.RendererBuild}`), repository + sqlc for `renderer_build`, `main.go` + `cmd/asset-worker/main.go` wiring.

**Interfaces:**
- Consumes: D1's HTTP contract.
- Produces: `pdfclient.New(baseURL string, httpClient *http.Client) *Client`; `(*Client).Render(ctx context.Context, pdf []byte, pages int) (*Result, error)` with `Result{Pages []Page; PageCount int; Renderer string; Metrics Metrics}`, `Page{N, W, H int; JPEG []byte}`; sentinel errors `ErrEncrypted`, `ErrCorrupt`, `ErrLimit` (422 codes), `ErrBusy` (503), `ErrDown` (connection refused/timeouts/5xx). Malformed or oversized answers ⇒ `ErrCorrupt`.
- `PreviewJob` gets `WithPDF(client PDFRenderer, enabled bool)` where `type PDFRenderer interface{ Render(ctx context.Context, pdf []byte, pages int) (*pdfclient.Result, error) }` (fake in tests).

- [ ] **Step 1: failing tests:**
  - client: `TestClient_AnswerOversized_ErrCorrupt` (17 MiB body), `TestClient_AnswerNotJSON_ErrCorrupt`, `TestClient_422Codes_Mapped`, `TestClient_503_ErrBusy`, `TestClient_Refused_ErrDown`.
  - usecase: `TestPDF_NotMagic_PDFCorrupt` (`.pdf` member without `%PDF-` never reaches the renderer), `TestPDF_ZeroPages_PDFCorrupt`, `TestPDF_FewerPagesThanAsked_StoresThose`, `TestPDF_PageNotJPEG_PDFCorrupt` (re-decode through `imaging.Watermarked` fails), `TestPDF_Encrypted_Code`, `TestPDF_Busy_Retried_NotFailed`, `TestPDF_RendererDown_ThirdAttempt_RendererOff_ImagesStillWork`, `TestPDF_StaleAttempt_WritesNothing` (lostClaim path), `TestPDF_Pages_Watermarked_Moderated` (pages go to `image.moderate` with kind `preview`, status `MODERATING`), `TestPDF_P1Render_NamesRendererBuild`, `TestPDF_FlagOff_NotOffered_QueuedFails_PublishedHidden` (options without pdf, create 422 `NOT_PREVIEWABLE`, queued → `FAILED: RENDERER_OFF`, guest list empty, old key 403), `TestPDF_AndImages_BothPublished_Independent`.
  - repository: `TestPreviewRepo_PDFStrategy_RendererBuild` (integration).
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3:** implement. `renderPDF`: read member through `MaxPDFBytes + 1`, check `%PDF-`, `Render(ctx, data, 5)` (the renderer applies the 20 % rule); `ErrBusy`/`ErrDown` return a retryable error while `attempt < 3`, then `FAILED: RENDERER_OFF`; every page through `imaging.Watermarked(jpeg, previewLabel(...))`, then the image path's store + moderate code (extract it once, both strategies call it). Log one line: preview id, pages, `cpu_ms`, `peak_rss_kb`, `wall_ms`.
- [ ] **Step 4:** `WITH_REDIS=1 bash scripts/go-test.sh asset-service ./...` green; coverage of the new usecase code ≥ 80 %. Commit `feat(asset-service): PDF previews through pdf-renderer`.

### Task D4: web, E2E, STOP D

**Files:**
- Modify: `apps/web/lib/previews.ts` (`PreviewStrategy` adds `'pdf'`; `publishedPreviews` returns `document`), `PreviewManager.tsx` (third block "Trang PDF / PDF pages", pick one PDF like a workflow), `AssetPages.tsx`/`ui.tsx` (tab "Tài liệu / Document" using the existing pages viewer), their tests; `services/asset-service/test/e2e/e2e_preview.py` (section D, runs when `PREVIEW_PDF_ENABLED=true`, otherwise prints one skip line), `compose.e2e.yml` (pdf-renderer env), e2e README, `HANDOVER.md`, ADR-064 Part D addendum.
- UI work invokes `frontend-design` and `impeccable`; browser check light, dark, 375 px.

- [ ] **Step 1: failing tests:** vitest: PDF block offered only when the option exists, create sends `strategy: 'pdf'` + `source_path`, buyer Document tab shows only for a published pdf preview, each PDF error code has VN + EN text.
- [ ] **Step 2–3:** implement, `npx vitest run`, `npx tsc --noEmit -p .`, `npx eslint` clean.
- [ ] **Step 4: E2E section D** on p3e2e (flags on): a Windows-zipped bundle with a generated 13-page PDF (text + one embedded image), an encrypted PDF and a 12 MB PDF → options lists the two small ones (`too_large: 1`) → create → `READY` with 2 pages (13/5) → wrong hash 409, publish → `P1_RENDER` names `pdf-renderer/pdfium-wasm` and the source sha256, `verify_asset.mjs` VERIFIED → guest Document key, bytes equal the receipt hashes; encrypted → `FAILED: PDF_ENCRYPTED`; `docker stop p3e2e-pdf-renderer-1` → a new PDF preview retries then `FAILED: RENDERER_OFF` while an image preview still reaches `READY`; restart; `PREVIEW_PDF_ENABLED=false` restart → published PDF hidden, old key 403, image preview still served; the isolation script green. Print render time, `cpu_ms`, `peak_rss_kb` and `docker stats` peak of pdf-renderer.
- [ ] **Step 5:** regression: `e2e_preview.py` sections A–C with the PDF flag off (63/63) and on; p3, evidence, images; Go suites; web. `graphify update .`. Commit.

**STOP D.** Report: G0 numbers, measured CPU/RAM on the local stack, isolation script output, test results, residual risks. Wait.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| G0 fails on the ARM VPS | medium | Part D closed without touching A–C; alternatives reported |
| PDFium memory-safety CVE | high over a year | two isolation layers, monthly bump, own flag off |
| go-pdfium default mounts the host FS | certain if forgotten | empty `FSConfig` + `TestChild_HostFilesystem_NotReachable` |
| Renderer RAM spike next to the app on one host | medium | 768 MiB cap, one document at a time, child exits per document |
| Prebuilt `pdfium.wasm` cannot be reproduced | certain | pinned by `go.sum`; NOTICE; only bytes Prova re-encodes are served |
| `go 1.26.0` directive breaks a dependency of asset-service | low | Go 1.26 toolchain is already used for builds (ADR-003); full suite + E2E |
