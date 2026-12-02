# PE-1 Part C: Static Preview (images and n8n workflow): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session; the owner does not want subagents). Steps use checkbox (`- [ ]`) syntax.
>
> **Status: Proposed 02/12/2026. NOT approved.** Part A approved (D-14), Part B approved at STOP B (D-16). This file replaces Tasks 12–16 of `2026-12-01-verified-pe1.md`. Parts D and E stay unapproved.

**Goal:** A seller turns images or an n8n workflow inside the sealed bundle into a watermarked, moderated preview, tests it privately, publishes it, and buyers see it on the asset page; nothing the seller uploaded is served as is.

**Architecture:** asset-service (API) records a preview request and enqueues `asset.preview` through the outbox. asset-worker decrypts the sealed original to a temp file, re-checks `content_hash`, normalises entry names, and either re-encodes up to 12 images with a burned-in watermark (stored in `asset-media`, sent to the existing NSFW queue with kind `preview`) or projects the workflow JSON field by field into a small graph. asset-worker also takes the moderation results, so the `P1_RENDER` receipt is signed where the key lives. asset-service serves the page list, thumbnails openly and large pages with a 15-minute token.

**Tech Stack:** Go 1.26 toolchain, Fiber v2, pgx, golang-migrate, RabbitMQ, MinIO, Redis, `golang.org/x/image` (already in `go-imaging`: `font/opentype`, `font/gofont/goregular`, `draw`, `math/f64`), Python 3.11 (ai-service, one line), Next.js 14. **No new dependency.**

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §5 (0019), §6 (`P1_RENDER`), §7 (preview rows), §8, §10 (preview flows), §11, §12 (Preview). Where this plan differs, the difference is listed in "Changes from the first plan".

## Global Constraints

- No change under `contracts/`, `services/blockchain-service/`, `services/mcp-server/`, `services/escrow-service/`, `services/dispute-service/`, `services/job-service/`, `services/user-service/`. Allowed outside asset-service and web: `services/ai-service/app/moderation/consumer.py` (one kind) and `services/api-gateway/internal/proxy/proxy.go` (one route), each with its test.
- No new Go module, npm package or Python package.
- `PREVIEW_ENABLED` defaults to `false`. With the flag off: no preview route answers except 404, nothing is enqueued, the web shows no preview UI, and every Part B response is unchanged.
- Seller code is never executed. No seller byte is served unchanged on `provaspace.app`: only JPEG that Prova encoded and JSON that Prova built field by field.
- The asset state machine, verdicts and listing rules do not change. Listing never needs a preview. A failed preview is shown to the seller only.
- A preview is bound to the `content_hash` it was rendered from. Only previews of the asset's current `content_hash` are ever shown to anyone but the owner.
- Moderation is fail-closed: a page is served only when `approved`; ai-service down ⇒ the preview stays `MODERATING`.
- Errors wrapped `fmt.Errorf("X.Y: %w", err)`; SQL parameterized; new usecase files ≥ 80 % coverage; Go tests via `bash scripts/go-test.sh asset-service ./...`.
- Every string in Vietnamese and English. UI work invokes `frontend-design` and `impeccable`; browser check in light, dark and 375 px.
- One commit per task, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `graphify update .` at the end; push only when the owner asks. Branch `feature/verified-preview` from `feature/verified-evidence` (`52cc721c`), same worktree.

## Decisions the owner makes before code

| # | Question | Recommendation | If the other way |
|---|---|---|---|
| C-1 | Token for large pages (spec §7: HMAC token with a new `PREVIEW_TOKEN_SECRET`) | **Random token in Redis, 15 min**, the pattern `redisx.DownloadTokens` already uses. No new secret to add at staging; a disabled or unlisted preview stops at once because every request also re-checks the preview | HMAC token: no Redis read per page, but one more staging secret and a token stays valid until it expires |
| C-2 | What the access log stores (S-3: "access is logged") | One row per token: preview, account id or guest, time. **No IP stored**; rate limits keep using the IP in memory as today. Rows older than 13 months removed by the sweep | Spec version: a keyed hash of the IP, which needs another secret and is still personal data under NĐ 13 |
| C-3 | Which images go in | Seller ticks up to **12** from the detected list (default: the first 12 by path). One workflow file per workflow preview | Automatic first 12: one click less, but the seller cannot leave out a private screenshot |
| C-4 | Seller uploads a new bundle version | Previews of the old `content_hash` disappear from buyers at once; the seller page offers **"Create again"** with the same selection. No automatic re-render | Automatic re-render: convenient, but renders and moderates on every version without the seller asking |
| C-5 | Admin disable | A **"Disable preview"** action (reason 5–500 chars) in the existing admin asset drawer, calling `POST /moderation/previews/:pid/disable`. No new admin query dataset (that needs a user-service change) | Spec version: `admin_read.asset_previews` + a new dataset in user-service |
| C-6 | Workflow text (node names) is not image-moderated | Published without automatic moderation; names are cut to 60 chars, control and bidi characters stripped, shown as text; buyers can report and moderators disable | Hold every workflow for a moderator: safer, but a human queue for each preview |
| C-7 | Services outside asset-service | ai-service: kind `preview` (one line + test). Gateway: `POST /assets/:id/preview-sessions` with OptionalAuth (one route + guard test). Deploy order becomes ai-service → asset-service/worker → gateway → web | Without them: no image moderation, and guests cannot open large pages |

## Changes from the first plan

| First plan | Now | Why |
|---|---|---|
| `preview_sessions` with HMAC token and IP hash | Redis token + `preview_views` log without IP | C-1, C-2 |
| Moderation results handled like asset images in the API process | Handled in **asset-worker** (`image.moderated.preview`) | READY issues the `P1_RENDER` receipt, and the signing key lives only in asset-worker (D-15, B-2) |
| `admin_read.asset_previews` view and admin list | Action in the existing admin asset drawer | C-5; no user-service change |
| Options found by opening the bundle | Options from the stored file tree; the worker confirms magic bytes at render | No 500 MB decrypt in the API process for a list |
| Separate `preview_session.go` | `Sessions` in `preview_usecase.go`, store in `internal/redisx/previews.go` | One small type; the Redis code sits next to `downloads.go` |
| `PreviewPanel` tabs only | Tabs **Pages** and **Workflow** added to the existing `PreviewPanel`, seller manager next to `AssetImagesManager` in `AssetUpdateView`, private test in `AssetPreviewWatermarkView` | The screens already exist; no new route |
| Workflow drawing (not specified) | Static SVG from n8n node positions with a text list beside it; no graph library | No dependency; text only, no HTML injection path |

## Review Focus

1. **Bundle zipped on Windows** (backslash names, `A.png` and `a.png`): options list and the job find the same files; the collision keeps the first by raw-name order and is reported. Owner: C1 (`TestNormalizeEntry`, `TestOptions_WindowsNames_Found`).
2. **ai-service down for hours:** pages stay `pending`, nothing is served, the sweep asks again after `MODERATION_RETRY_AFTER`, READY arrives when it is back. Owner: C2, C5 (E2E stops `p3e2e-ai-service-1`).
3. **New version published while a preview renders:** the preview finishes bound to its own hash and is never shown for the new version. Owner: C1 (`TestPreview_NewVersionDuringRender_BoundToOwnHash`), C3.
4. **Workflow JSON with credentials, pinned data and long notes:** none of 12 planted secret strings reaches the DB row, API JSON or logs. Owner: C2 (`TestProjectWorkflow_SecretsNeverAppear`).
5. **Unlist, freeze or delete after publishing:** previews vanish for guests and strangers (pages 404, token refused) while the owner and entitled buyers keep access by the listing rule. Owner: C3 (access matrix).

## File map

| File | Responsibility |
|---|---|
| `services/asset-service/migrations/0019_asset_previews.{up,down}.sql` | `asset_previews`, `preview_pages`, `preview_views` |
| `…/internal/entity/preview.go` | structs, states, error codes |
| `…/internal/repository/preview_repository.go` + integration test | hand-written SQL, CAS on status |
| `…/internal/usecase/preview_paths.go` | name normalisation, detection of options |
| `…/internal/usecase/preview_usecase.go` | API side: options, create, publish, unpublish, delete, disable, list, sessions, page bytes |
| `…/internal/usecase/preview_job.go` | worker side: render, moderation results, READY + `P1_RENDER`, sweep |
| `…/internal/usecase/preview_workflow.go` | n8n projection |
| `…/internal/redisx/previews.go` | preview tokens |
| `…/internal/handler/preview_handler.go` | routes |
| `packages/go-imaging/watermark.go` | `Watermarked` |
| `services/ai-service/app/moderation/consumer.py` | kind `preview` |
| `services/api-gateway/internal/proxy/proxy.go` | one OptionalAuth route |
| `apps/web/lib/previews.ts`, `app/components/marketplace/{AssetPages,WorkflowGraph,PreviewManager}.tsx` | client and UI |

---

### Task C1: Schema, names, options, create

**Files:** Create `migrations/0019_asset_previews.{up,down}.sql`, `internal/entity/preview.go`, `internal/repository/preview_repository.go` + `preview_repository_integration_test.go`, `internal/usecase/{preview_paths.go,preview_usecase.go}` + tests. Modify `internal/config/config.go` (`PREVIEW_ENABLED`), `internal/queue/*` (queue `asset-worker.preview`, key `asset.preview`).

**Schema:** spec §5 `0019` for `asset_previews` and `preview_pages`, with `asset_previews.selection TEXT[]` (the chosen raw entry names, ≤ 12). `preview_views(id, preview_id FK, account_id UUID NULL, viewed_at)`, index on `viewed_at`. Partial UNIQUE(`asset_id`, `strategy`) where status not in (`FAILED`, `DISABLED`). Indexes on every FK. Down drops the three tables (previews are re-creatable; no refusal).

**Interfaces:**
```go
// entity
const ( PreviewQueued = "QUEUED"; PreviewRendering = "RENDERING"; PreviewModerating = "MODERATING"; PreviewReady = "READY"; PreviewFailed = "FAILED"; PreviewDisabled = "DISABLED" )
type Preview struct { ID, AssetID uuid.UUID; ContentHash, Strategy, Status, ErrorCode, ErrorDetail string; Selection []string; Graph json.RawMessage; Published bool; Attempts int; RequestedBy uuid.UUID; CreatedAt, UpdatedAt time.Time; PublishedAt, DisabledAt *time.Time; DisabledBy *uuid.UUID; DisabledReason string; Pages []PreviewPage }
type PreviewPage struct { N int; SourcePath, SourceSHA256, OutputSHA256, Status string; W, H int; RequestedAt time.Time }
// paths
func NormalizeEntry(raw string) (string, bool)                    // backslash→slash; refuse absolute, drive letter, "..", NUL, empty
type PreviewOption struct { Strategy string; Count int; SourcePaths []string; Reason string }
func DetectOptions(tree []PreviewEntry) []PreviewOption           // candidates by extension and size; ≤ 20 paths each
// usecase (API process)
func (u *PreviewUsecase) Options(ctx context.Context, owner, assetID uuid.UUID) ([]PreviewOption, error)
func (u *PreviewUsecase) Create(ctx context.Context, owner, assetID uuid.UUID, strategy string, selection []string) (*entity.Preview, error) // 202; ErrPreviewExists 409, ErrNotPreviewable 422
```
`Options` never decrypts: it reads the stored `preview.tree` (path and size of every entry, written at upload for every asset) and offers candidates by extension and size (`png/jpg/jpeg/webp` ≤ 5 MB; `.json` ≤ 2 MB). The worker confirms magic bytes and the n8n shape when it renders and counts what it skips, with the reason. Selection holds tree paths; the worker maps each raw entry name through `NormalizeEntry` + `filescan.StripFormat` to find it (the collision rule decides ties).

- [ ] **Step 1: failing tests:** `TestNormalizeEntry` (table: `a\b.png`→`a/b.png`; `/etc/x`, `C:\x`, `..\x`, `a/../b`, `a\x00b`, `""` refused), `TestDetectOptions_CaseCollision_FirstKeptAndReported`, `TestOptions_WindowsNames_Found`, `TestOptions_NotOwner_404`, `TestCreate_Twice_409`, `TestCreate_SelectionNotInOptions_422`, `TestCreate_Over12_422`, `TestCreate_FlagOff_404`, `TestCreate_RateLimit20PerDay`, `TestPreview_StateTable` (allowed transitions only), integration `TestPreviewRepo_CASStatus_OneWinner`, `TestPreviewRepo_PartialUnique_AfterFailedAllowed`.
- [ ] **Step 2:** `bash scripts/go-test.sh asset-service ./internal/usecase ./internal/repository -run 'Preview|NormalizeEntry|DetectOptions|Options|Create_'` → FAIL (undefined).
- [ ] **Step 3:** implement; `Create` writes the row and the `asset.preview` outbox event in one transaction.
- [ ] **Step 4:** same command → PASS, then `./...`.
- [ ] **Step 5:** commit `feat(asset-service): preview requests and safe entry names`.

### Task C2: Render job, watermark, workflow projection

**Files:** Create `packages/go-imaging/watermark.go` + test, `internal/usecase/{preview_job.go,preview_workflow.go}` + tests. Modify `cmd/asset-worker/main.go` (consumer on `asset-worker.preview`, prefetch 1).

**Interfaces:**
```go
func Watermarked(data []byte, label string) (thumb, large Variant, err error) // same caps and sizes as Gallery; diagonal tiled label, 18 % opacity, drawn before encoding
func ProjectWorkflow(raw []byte) (Graph, error) // ErrWorkflowInvalid, ErrWorkflowTooLarge
type Graph struct { Nodes []GraphNode `json:"nodes"`; Edges []GraphEdge `json:"edges"` }
type GraphNode struct { ID, Name, Type string; X, Y float64 }   // name ≤ 60 runes, control/bidi stripped; type ^[A-Za-z0-9@/._-]{1,80}$
type GraphEdge struct { From, To string }
func (j *PreviewJob) Handle(ctx context.Context, payload []byte) error
```
Label: `PROVA PREVIEW · <first 8 of asset id>`, font `gofont/goregular`. Limits: 2 MB JSON, 300 nodes, 1,000 edges; dangling edges dropped. Object keys `previews/<preview_id>/<n>-{thumb,lg}.jpg` in `asset-media`. The job: CAS `QUEUED→RENDERING` → decrypt to temp → `content_hash` must equal the preview's (else `FAILED: HASH_MISMATCH`) → render → store → images: pages `pending` + one `image.moderate` per page (`kind: preview`, `ref_id` page id, `parent_id` preview id) and status `MODERATING`; workflow: `graph` stored, status `READY`. Temp file removed on every path.

- [ ] **Step 1: failing tests:** `TestWatermarked_PixelsDiffer_InEveryQuadrant`, `TestWatermarked_SameCapsAsGallery`, `TestWatermarked_DeterministicBytes`; `TestProjectWorkflow_SecretsNeverAppear` (fixture with 12 planted strings in `parameters`, `credentials`, `pinData`, `staticData`, `webhookId`, `notes`, `meta`, and a long name; none is a substring of the output JSON or the captured log), `_Over300Nodes`, `_Over2MB`, `_BadType_Refused`, `_BidiStripped`, `_NotN8n_Invalid`, `_DanglingEdge_Dropped`; `TestPreviewJob_Images_Max12_SkippedCounted`, `_ImageTooLarge_SkippedWithReason`, `_NoUsableImage_Failed`, `_HashMismatch_Failed`, `_Redelivered_NoDuplicatePages`, `_TempFileRemoved_OnEveryPath`, `_Workflow_ReadyWithoutModeration`, `TestPreview_NewVersionDuringRender_BoundToOwnHash`, `TestPreviewJob_FlagOff_Acked`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./internal/usecase` and `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/packages/go-imaging:/src" -w /src golang:1.26-alpine go test ./...`).
- [ ] **Step 5:** commit `feat(asset-service): render watermarked image and workflow previews`.

### Task C3: Moderation, READY receipt, sweep

**Files:** Modify `preview_job.go` (+ test), `evidence_usecase.go` (issue `P1_RENDER`), `services/ai-service/app/moderation/consumer.py` (`KINDS = ("asset", "job", "preview")`) + its pytest, `cmd/asset-worker/main.go` (bind `image.moderated.preview`; sweep on the existing ticker).

**Interfaces:** `func (j *PreviewJob) HandleModerated(ctx context.Context, payload []byte) error`; `func (j *PreviewJob) Sweep(ctx context.Context) (int, error)`; `func (u *EvidenceUsecase) IssueRender(ctx context.Context, p *entity.Preview) error` (adds `render{preview_id, strategy, renderer, pages[{n, source_sha256, output_sha256}]}`, dedupe = preview id).

Rules: `safe` ⇒ page `approved`; `nsfw` ⇒ `rejected` and its objects deleted; anything else leaves it pending. When no page is pending: ≥ 1 approved ⇒ `READY` + `P1_RENDER` (when `EVIDENCE_ENABLED`); none ⇒ `FAILED: MODERATION_REJECTED`. Sweep: re-ask pages pending longer than `MODERATION_RETRY_AFTER`; re-queue `QUEUED`/`RENDERING` older than 15 min (max 3 attempts, then `FAILED: INTERNAL`); delete objects of `FAILED`/`DISABLED`/deleted previews and of soft-deleted assets; delete `preview_views` older than 13 months.

- [ ] **Step 1: failing tests:** `TestModerated_AllApproved_ReadyAndOneP1Receipt`, `_SomeRejected_ReadyWithApprovedOnly`, `_AllRejected_Failed`, `_ErrorVerdict_StaysPending`, `_Duplicate_NoSecondReceipt`, `_EvidenceOff_ReadyNoReceipt`; `TestSweep_PendingPages_AskedAgain`, `TestSweep_StuckRendering_RequeuedMax3`, `TestSweep_FailedPreview_ObjectsDeleted`, `TestSweep_ViewsOlderThan13Months_Deleted`; pytest `test_preview_kind_routes_to_preview`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./...`; `docker compose … run --rm ai-service pytest app/moderation -q` as in the ai-service README).
- [ ] **Step 5:** commit `feat(asset-service): moderate previews and sign the render receipt`.

### Task C4: Routes, tokens, serving

**Files:** Create `internal/handler/preview_handler.go` + test, `internal/redisx/previews.go`. Modify `preview_usecase.go`, `asset_handler.go` (wiring), `main.go`, `api/openapi.yaml`, `HANDOVER.md`, `services/api-gateway/internal/proxy/proxy.go` + its tests.

**Routes:** spec §7 preview rows. `GET /assets/:id/previews` (guest: published + READY + current hash, only `approved` pages; owner: everything with status and error), `POST /assets/:id/previews`, `POST …/:pid/publish|unpublish`, `DELETE …/:pid`, `GET /assets/:id/preview-options`, `POST /assets/:id/preview-sessions` `{preview_id}` → 201 `{token, expires_at}`, `GET /assets/:id/previews/:pid/pages/:n/:size` (`thumb` open, `lg` needs `?s=`), `POST /moderation/previews/:pid/disable` `{reason}`. Access = `viewable()` (listing rule, owner, entitled buyer) plus moderators. Rate limits: sessions 30/min, pages 600/min, per account or IP. Headers on page bytes: `image/jpeg`, `nosniff`, `Content-Security-Policy: default-src 'none'`; `thumb` `public, max-age=3600`; `lg` `private, no-store`. Gateway: `api.Post("/assets/:id/preview-sessions", cfg.OptionalAuth, asset)` before the `/assets/*` RequireAuth block.

- [ ] **Step 1: failing tests:** token expired, unknown, other preview, after disable ⇒ 403 `PREVIEW_TOKEN`; matrix {guest, stranger, owner, entitled buyer, moderator} × {listed, unlisted, frozen, unpublished, disabled, old content hash} × {list, thumb, lg} as one table test; `TestSession_LogsAccountNoIP` (row has no IP column, guest row has NULL account); `TestPages_PendingNeverServed`; headers on `thumb` and `lg`; `TestDisable_ReasonLength`; `TestRoute_PreviewOptions_NotShadowedByID`; `TestPreviewRoutes_FlagOff_404`; gateway: guest POST reaches asset-service, MCP token on the new route refused, existing guard test unchanged otherwise.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./...` for asset-service and `bash scripts/go-test.sh api-gateway ./...`).
- [ ] **Step 5:** commit `feat(asset-service): preview routes, page tokens and serving`.

### Task C5: Web preview, seller manager, admin disable

**Files:** Create `apps/web/lib/previews.ts` + test, `app/components/marketplace/{AssetPages,WorkflowGraph,PreviewManager}.tsx` + tests. Modify `PreviewPanel` in `ui.tsx` (tabs **Pages**, **Workflow**), `AssetDetailsView.tsx`, `AssetUpdateView.tsx` (manager next to `AssetImagesManager`), `AssetPreviewWatermarkView.tsx` (private test before publishing), admin asset drawer (Disable preview + reason).

**Behaviour:** tabs appear only when a published preview exists; the viewer fetches a token on open and renews it at 80 % of its life; a 403 renews once silently, then shows a message; the note under the viewer is permanent (VN "Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình." / EN "This preview is watermarked. Watermarks and download limits cannot stop screenshots or screen recording."). Seller manager: detected options, tick images (≤ 12), create, live status, readable error for every code of spec §8, publish toggle, page list with moderation state, "Create again" for an old version (C-4), and the D-2 note for raw HTML bundles (screenshots via the gallery; automatic screenshots later). WorkflowGraph: SVG from node positions, text only (no `dangerouslySetInnerHTML` in the file), plus a node list for keyboard and screen readers.

- [ ] **Step 1: failing tests:** tabs only with a published preview; token renewed at 80 %; 403 ⇒ one silent renewal then a message; every error code has VN and EN text (loop over the list); note always visible; workflow with 300 nodes renders as text; no `dangerouslySetInnerHTML` in `WorkflowGraph.tsx` (source read in the test); manager: selection capped at 12, publish toggle calls the right route, "Create again" on an old hash; admin: disable needs 5–500 chars.
- [ ] **Step 2–4:** FAIL → implement (`frontend-design`, `impeccable`) → PASS (`npx vitest run lib app/components/marketplace app/components/admin app/components/presentation`, `npx tsc --noEmit -p .`, `npx eslint` on changed files); browser check light, dark, 375 px.
- [ ] **Step 5:** commit `feat(web): watermarked previews for buyers and sellers`.

### Task C6: Local end-to-end and close

- [ ] p3e2e stack with `PREVIEW_ENABLED=true EVIDENCE_ENABLED=true`, ai-service with the real NSFW model (`COMPOSE_PROFILES=worker,chain,ai`), rebuilt asset-service, gateway, ai-service.
- [ ] `test/e2e/e2e_preview.py`: an image pack zipped on Windows and an n8n bundle with planted credentials → options → create → `MODERATING` → `READY` → `P1_RENDER` anchored on Anvil and `verify_asset.mjs` VERIFIED → publish → guest list, thumb, token, lg (headers) → no planted secret anywhere (API, DB dump of the row, worker logs) → **`docker stop p3e2e-ai-service-1`**: a new preview stays `MODERATING` and private, start it again ⇒ READY → unlist hides it from guests, owner still sees it → new bundle version ⇒ old preview hidden, "create again" works → admin disable ⇒ pages 404 and tokens refused.
- [ ] Browser: seller creates and publishes, buyer opens Pages and Workflow, light/dark/375 px, no console errors.
- [ ] Regression: asset-service `./...`, gateway, `go-imaging`, ai-service moderation tests, web full suite, E2E p3/p4/p6/p7 + `e2e_evidence.py` + `e2e_images.py`, then p5 last (it truncates).
- [ ] Recovery drill: `PREVIEW_ENABLED=false` ⇒ preview routes 404 and Part B responses unchanged; Part B image runs on the 0019 schema.
- [ ] ADR-064 addendum (or ADR-065 if you prefer a separate record) as Proposed; HANDOVER rows for the queue, topics, bucket keys, token and sweep; `graphify update .`; commit.

**STOP C.** Report the E2E run, the secret-leak checks, render time and asset-worker peak memory for 12 images, test totals, deploy order, and the flags to set. Wait for approval before Part D (which first needs S-7 and the G0 probe on the VPS).

## Deploy notes (for later, not part of this plan's approval)

1. ai-service (kind `preview`) first, then migration 0019 (additive), asset-service + asset-worker with `PREVIEW_ENABLED=false`, then the gateway, then web.
2. No new secret (C-1, C-2).
3. Turn `PREVIEW_ENABLED` on; nothing is rendered until a seller asks.

## Rollback

`PREVIEW_ENABLED=false` hides every preview route and UI at once; rows and objects stay private. Single previews are disabled by moderators. The Part B image runs on the 0019 schema (additive). The down migration drops the three tables; objects under `previews/` are then removed by hand.
