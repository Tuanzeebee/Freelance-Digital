# PE-1 Part C: Static Preview (images and n8n workflow): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session; the owner does not want subagents). Steps use checkbox (`- [ ]`) syntax.
>
> **Status: Approved with changes 02/12/2026 (D-17).** The changes are written into the spec (§5–§8, §10, §11) and below. Part A approved (D-14), Part B approved (D-16). This file replaces Tasks 12–16 of `2026-12-01-verified-pe1.md`. Parts D and E stay unapproved.

**Goal:** A seller turns images or an n8n workflow inside the sealed bundle into a watermarked, moderated preview, reviews and confirms it, publishes it, and buyers see it on the asset page; nothing the seller uploaded is served as is, and a signed `P1_RENDER` receipt proves which asset version produced what was published.

**Architecture:** asset-service (API) records a preview request and enqueues `asset.preview` through the outbox. asset-worker claims it with a fencing `attempt`, decrypts the sealed original to a temp file, re-checks `content_hash`, normalises entry names, and either renders owner-only candidate thumbnails (images) or projects the workflow JSON field by field. After the seller confirms a selection, it re-encodes up to 12 images with a burned-in watermark and sends each page to the existing NSFW queue (kind `preview`). asset-worker takes the moderation results and issues the `P1_RENDER` receipt when the seller publishes, so signing stays where the key lives. Every page is served only with a 15-minute Redis key that is revoked as a set.

**Tech Stack:** Go 1.26 toolchain, Fiber v2, pgx, golang-migrate, RabbitMQ, MinIO, Redis, `golang.org/x/image` (already in `go-imaging`: `font/opentype`, `font/gofont/goregular`, `draw`, `math/f64`), Python 3.11 (ai-service, one line), Next.js 14. **No new dependency.**

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §5 (0019), §6 (`P1_RENDER`), §7 (preview rows, key), §8, §10, §11, §12 (Preview).

## Global Constraints

- No change under `contracts/`, `services/blockchain-service/`, `services/mcp-server/`, `services/escrow-service/`, `services/dispute-service/`, `services/job-service/`, `services/user-service/`. Outside asset-service and web only `services/ai-service/app/moderation/consumer.py` (kind `preview`) and `services/api-gateway/internal/proxy/proxy.go` (one route), each with its test.
- No new Go module, npm package or Python package.
- `PREVIEW_ENABLED` defaults to `false`: every preview route 404, nothing enqueued, no preview UI, every Part B response unchanged.
- Seller code is never executed. Only JPEG that Prova encoded and JSON that Prova built field by field is served.
- Nothing is pre-selected or published without the seller's explicit confirmation (C-3, C-6).
- Moderation is fail-closed: a page is served only when `approved`; ai-service down ⇒ `MODERATING`, nothing public.
- Every write of a render is conditioned on its `attempt`; `FAILED`/`DISABLED` previews never change again (C-4).
- Keys: 15 minutes, scoped `{asset_id, preview_id, content_hash, attempt, resource}`, revoked as a set on disable, unpublish, delete and supersede; each page request also re-checks the row (C-1, C-5).
- No IP or device data stored; views keep account id or a random guest session id and are deleted after 90 days (C-2). Rate limiting keeps the IP in memory only.
- Page bytes: `image/jpeg`, `nosniff`, `Content-Security-Policy: default-src 'none'`, `private, no-store`.
- The asset state machine, verdicts and listing rules do not change.
- Errors wrapped `fmt.Errorf("X.Y: %w", err)`; SQL parameterized; new usecase files ≥ 80 % coverage; Go tests via `bash scripts/go-test.sh asset-service ./...`.
- Every string in Vietnamese and English. UI work invokes `frontend-design` and `impeccable`; browser check light, dark, 375 px.
- No deploy, no Fuji transaction, no staging change. One commit per task, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `graphify update .` at the end; push only when the owner asks. Branch `feature/verified-preview` from `feature/verified-evidence`, same worktree.

## Owner decisions (D-17)

| # | Decision |
|---|---|
| C-1 | Random 15-minute Redis keys scoped to asset, preview version (`content_hash` + `attempt`) and resource; per-preview key set revoked at once; guest key endpoint rate-limited |
| C-2 | Views: account id or guest session id + time; no IP, no device fingerprint; 90 days |
| C-3 | Nothing pre-selected; candidate thumbnails; seller ticks ≤ 12 and confirms before rendering, and confirms again before publishing |
| C-4 | A new bundle version (a child asset with `parent_asset_id`) sealed ⇒ the parent's previews `FAILED: SUPERSEDED`, keys revoked; no auto re-render; attempt fencing stops stale workers |
| C-5 | Disable from the existing admin asset panel; required reason 5–500; admin id, time, reason recorded; immediate |
| C-6 | Workflow allowlist (id, name, type, position, connections); seller reviews the whole diagram, chooses names or generic labels, confirms |
| C-7 | ai-service and gateway only; magic-byte typing, size and dimension caps, bounded member reads, header check before decode, guest rate limits, fail-closed NSFW |
| P1 | `P1_RENDER` binds asset id, bundle version, input `content_hash`, `preview_hash`, selected sources, renderer build, watermark policy, render time (spec §6) |

## Changes from the first plan

| First plan | Now | Why |
|---|---|---|
| HMAC token, `preview_sessions` with IP hash, 13 months | Redis key set, `preview_views` without IP, 90 days | C-1, C-2 |
| Images: first 12 automatically | `SCANNING → SELECTING` with owner-only candidate thumbnails, then confirm | C-3 |
| Preview bound to `content_hash` only | plus `attempt` fencing, and supersede when a child version is sealed | C-4; a new version is a new asset row in Prova |
| `P1_RENDER` at READY | at publish, issued by asset-worker from an outbox event | binds what was actually published (labels, approved pages); key lives in the worker |
| Moderation results in the API process | in asset-worker | same reason |
| `admin_read.asset_previews` + admin list | button in the existing admin asset drawer | C-5; no user-service change |
| Options from opening the bundle | from the stored `preview.tree` (path, size); magic bytes confirmed at scan | no 500 MB decrypt in the API for a list |
| `thumb` public, cached 1 h | every size by key, `no-store` | revocation must be immediate |

## Review Focus

1. **Stale worker:** a render re-queued by the sweep while the first attempt is still running; the first finishes last. Only the newer attempt's pages exist and are served. Owner: C2 (`TestPreviewJob_StaleAttempt_WritesNothing`).
2. **Revocation:** a guest holds a valid key; the moderator disables the preview (or the seller unpublishes, or a new version is sealed). The next page request is 403 and the Redis set is empty. Owner: C4 (`TestPages_KeyAfterDisable_403`), C3 (`TestSupersede_RevokesKeys`).
3. **ai-service down for hours:** pages stay `pending`, nothing is public, the sweep asks again, READY arrives later. Owner: C3, C6 (E2E stops `p3e2e-ai-service-1`).
4. **Workflow JSON with credentials, pinned data and long notes:** none of 12 planted secret strings reaches the DB row, API JSON, receipt or logs, in either label mode. Owner: C2, C3.
5. **Bundle zipped on Windows** (`img\a.png`, `A.png` + `a.png`): candidates, selection and render find the same files; the collision keeps the first by raw name and is reported. Owner: C1, C2.

## File map

| File | Responsibility |
|---|---|
| `services/asset-service/migrations/0019_asset_previews.{up,down}.sql` | `asset_previews`, `preview_candidates`, `preview_pages`, `preview_views` |
| `…/internal/entity/preview.go` | structs, states, codes |
| `…/internal/repository/preview_repository.go` + integration test | hand-written SQL; CAS on status and attempt |
| `…/internal/usecase/preview_paths.go` | `NormalizeEntry`, `DetectOptions` |
| `…/internal/usecase/preview_usecase.go` | API side: options, create, select, publish, unpublish, delete, disable, list, keys, page bytes |
| `…/internal/usecase/preview_job.go` | worker side: scan, render, moderation results, receipt, supersede, sweep |
| `…/internal/usecase/preview_workflow.go` | n8n projection and generic labels |
| `…/internal/evidence/claims.go` | `Render` block |
| `…/internal/redisx/previews.go` | key store with per-preview sets |
| `…/internal/handler/preview_handler.go` | routes |
| `packages/go-imaging/watermark.go` | `Watermarked`, `WatermarkedThumb` |
| `services/ai-service/app/moderation/consumer.py` | kind `preview` |
| `services/api-gateway/internal/proxy/proxy.go` | `POST /assets/:id/preview-sessions` OptionalAuth |
| `apps/web/lib/previews.ts`, `app/components/marketplace/{AssetPages,WorkflowGraph,PreviewManager}.tsx` | client and UI |

---

### Task C1: Schema, names, options, create, selection

**Files:** Create `migrations/0019_asset_previews.{up,down}.sql`, `internal/entity/preview.go`, `internal/repository/preview_repository.go` + integration test, `internal/usecase/{preview_paths.go,preview_usecase.go}` + tests. Modify `internal/config/config.go` (`PREVIEW_ENABLED`), `internal/queue/*` (queue `asset-worker.preview`, key `asset.preview`).

**Schema:** spec §5 `0019` exactly. Down drops the four tables.

**Interfaces:**
```go
// entity
const ( PreviewScanning = "SCANNING"; PreviewSelecting = "SELECTING"; PreviewQueued = "QUEUED"; PreviewRendering = "RENDERING"; PreviewModerating = "MODERATING"; PreviewReady = "READY"; PreviewFailed = "FAILED"; PreviewDisabled = "DISABLED" )
type Preview struct { ID, AssetID uuid.UUID; ContentHash string; BundleVersion int; Strategy, Status, ErrorCode, ErrorDetail, Labels string; Attempt int; Selection []string; Graph, PublicGraph []byte; OutputHash, PreviewHash string; Published bool; PublishedAt *time.Time; RequestedBy uuid.UUID; DisabledBy *uuid.UUID; DisabledAt *time.Time; DisabledReason string; CreatedAt, UpdatedAt time.Time; Pages []PreviewPage; Candidates []PreviewCandidate }
type PreviewPage struct { ID uuid.UUID; Attempt, N, W, H int; SourcePath, SourceSHA256, ThumbSHA256, LgSHA256, Status string; RequestedAt time.Time }
type PreviewCandidate struct { K, W, H int; SourcePath string }
// event on asset.preview: {preview_id, asset_id, action: "scan"|"render"|"receipt"|"supersede", attempt}
// paths
func NormalizeEntry(raw string) (string, bool)        // backslash→slash; refuse absolute, drive letter, "..", NUL, empty
type PreviewOption struct { Strategy string; Count int; SourcePaths []string; Reason string }
func DetectOptions(tree []PreviewEntry) []PreviewOption // by extension and size (png/jpg/jpeg/webp ≤ 5 MB, .json ≤ 2 MB); ≤ 48 paths
// usecase (API)
func (u *PreviewUsecase) Options(ctx context.Context, owner, assetID uuid.UUID) ([]PreviewOption, error)
func (u *PreviewUsecase) Create(ctx context.Context, owner, assetID uuid.UUID, strategy, sourcePath string) (*entity.Preview, error) // images → SCANNING; workflow → QUEUED
func (u *PreviewUsecase) Select(ctx context.Context, owner, assetID, previewID uuid.UUID, paths []string) (*entity.Preview, error) // SELECTING → QUEUED; 1..12 of the candidates
```
Every state change and its `asset.preview` event are written in one transaction. Only sealed assets (PASSED and later, not deleted) accept a preview.

- [ ] **Step 1: failing tests:** `TestNormalizeEntry` (table: `a\b.png`→`a/b.png`; `/etc/x`, `C:\x`, `..\x`, `a/../b`, `a\x00b`, `""` refused), `TestDetectOptions_ByExtensionAndSize`, `TestDetectOptions_CaseCollision_FirstKeptAndReported`, `TestOptions_NotOwner_404`, `TestCreate_Images_StartsScanning_NothingSelected`, `TestCreate_Workflow_NeedsSourcePath`, `TestCreate_Twice_409`, `TestCreate_NotSealed_422`, `TestCreate_FlagOff_404`, `TestCreate_RateLimit20PerDay`, `TestSelect_Empty_Or13_422`, `TestSelect_NotACandidate_422`, `TestSelect_NotSelecting_409`, `TestPreview_StateTable` (allowed transitions only; `FAILED`/`DISABLED` terminal), integration `TestPreviewRepo_CAS_OneWinner`, `TestPreviewRepo_WrongAttempt_NoWrite`, `TestPreviewRepo_PartialUnique_AfterFailedAllowed`.
- [ ] **Step 2:** `bash scripts/go-test.sh asset-service ./internal/usecase ./internal/repository -run 'Preview|NormalizeEntry|DetectOptions|Options_|Create_|Select_'` → FAIL (undefined).
- [ ] **Step 3:** implement.
- [ ] **Step 4:** same command → PASS, then `./...`.
- [ ] **Step 5:** commit `feat(asset-service): preview requests, safe entry names and explicit selection`.

### Task C2: Scan, render, watermark, workflow projection

**Files:** Create `packages/go-imaging/watermark.go` + test, `internal/usecase/{preview_job.go,preview_workflow.go}` + tests. Modify `cmd/asset-worker/main.go` (consumer on `asset-worker.preview`, prefetch 1).

**Interfaces:**
```go
const WatermarkPolicy = "prova-wm-v1" // diagonal tiled label, 18 % opacity, gofont regular, every variant
func Watermarked(data []byte, label string) (thumb, large Variant, err error) // same caps and sizes as Gallery
func WatermarkedThumb(data []byte, label string) (Variant, error)              // candidates
func ProjectWorkflow(raw []byte) (Graph, error)                                // ErrWorkflowInvalid, ErrWorkflowTooLarge
func (g Graph) WithLabels(mode string) Graph                                   // "generic" ⇒ names "Step 1…n" in node order
type Graph struct { Nodes []GraphNode `json:"nodes"`; Edges []GraphEdge `json:"edges"` }
type GraphNode struct { ID string `json:"id"`; Name string `json:"name"`; Type string `json:"type"`; X float64 `json:"x"`; Y float64 `json:"y"` }
type GraphEdge struct { From string `json:"from"`; To string `json:"to"` }
func (j *PreviewJob) Handle(ctx context.Context, payload []byte) error // actions scan | render (receipt, supersede in C3)
```
Label `PROVA PREVIEW · <first 8 of asset id>`. Workflow: valid UTF-8 JSON, 2 MB, 300 nodes, 1,000 edges, name ≤ 60 runes with control and bidi characters stripped, type `^[A-Za-z0-9@/._-]{1,80}$`, dangling edges dropped; the output is built from a new struct, never by deleting keys. Members are read through `io.LimitReader(5 MB + 1)` or `(2 MB + 1)`. Object keys `previews/<preview_id>/<attempt>/cand-<k>.jpg`, `…/<n>-{thumb,lg}.jpg` in `asset-media`.

Job: claim (CAS expected status → working status, `attempt + 1`) → decrypt to temp → `content_hash` equal (else `FAILED: HASH_MISMATCH`) → **scan:** candidate thumbnails for confirmed images (≤ 48) → `SELECTING`; **render images:** the selection → pages `pending` + one `image.moderate` per page (`kind: preview`, `ref_id` page id, `parent_id` preview id) → `MODERATING`; **render workflow:** `graph` bytes + `output_hash` → `READY`. Temp file removed on every path. `output_hash` uses the spec §6 `preview_hash` rule over all approved pages (images, set in C3) or the review graph bytes (workflow).

- [ ] **Step 1: failing tests:** `TestWatermarked_PixelsDiffer_InEveryQuadrant`, `_SameCapsAsGallery`, `_DeterministicBytes`, `TestWatermarkedThumb_480`; `TestProjectWorkflow_SecretsNeverAppear` (12 planted strings in `parameters`, `credentials`, `pinData`, `staticData`, `webhookId`, `notes`, `meta`; none in the JSON of either label mode or the captured log), `_Over300Nodes`, `_Over2MB`, `_NotUTF8`, `_BadType_Refused`, `_BidiStripped`, `_NotN8n_Invalid`, `_DanglingEdge_Dropped`, `TestGraph_GenericLabels_NoNameLeft`; `TestPreviewJob_Scan_CandidatesOwnerOnly_NotModerated`, `_Scan_SVGRenamedPNG_Skipped`, `_Scan_BombHeader_Skipped`, `_Render_Max12`, `_Render_NoUsableImage_Failed`, `_HashMismatch_Failed`, `_Redelivered_NoDuplicatePages`, `_StaleAttempt_WritesNothing`, `_Disabled_WhileRendering_StaysDisabled`, `_TempFileRemoved_OnEveryPath`, `_Workflow_ReadyForReview`, `_FlagOff_Acked`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./internal/usecase` and `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/packages/go-imaging:/src" -w /src golang:1.26-alpine go test ./...`).
- [ ] **Step 5:** commit `feat(asset-service): scan and render watermarked image and workflow previews`.

### Task C3: Moderation, publish receipt, supersede, sweep

**Files:** Modify `preview_job.go`, `evidence/claims.go` (`Render`), `evidence_usecase.go` (`IssueRender`), `worker_usecase.go` (after sealing a child version: enqueue `supersede` for the parent when `PREVIEW_ENABLED`), `services/ai-service/app/moderation/consumer.py` + its pytest, `cmd/asset-worker/main.go` (bind `image.moderated.preview`; sweep on the existing ticker).

**Interfaces:**
```go
type Render struct { PreviewID, Strategy, PreviewHash, Labels string; Sources []RenderSource; Outputs []RenderOutput `json:"outputs,omitempty"`; GraphSHA256 string `json:"graph_sha256,omitempty"`; Renderer Runner; Watermark Watermark; RenderedAt string }
type RenderSource struct { Path string; Size int64; SHA256 string }
type RenderOutput struct { N int; ThumbSHA256, LgSHA256 string }
type Watermark struct { Policy, Text, Pattern string; Opacity float64; Variants []string }
func (j *PreviewJob) HandleModerated(ctx context.Context, payload []byte) error
func (u *EvidenceUsecase) IssueRender(ctx context.Context, p *entity.Preview) error // dedupe "preview_id:preview_hash"; Claims.Render set, Level P1_RENDER
func (j *PreviewJob) Sweep(ctx context.Context) (int, error)
```
Moderation: `safe` ⇒ `approved`; `nsfw` ⇒ `rejected` + objects deleted; else pending. No page pending: ≥ 1 approved ⇒ `READY` with `output_hash`; none ⇒ `FAILED: MODERATION_REJECTED`. Results for an older attempt are ignored. **Receipt:** the API publish (C4) enqueues `receipt`; the worker issues `IssueRender` when `EVIDENCE_ENABLED`, re-reading the row (still published, same `preview_hash`). **Supersede:** every non-terminal preview of the parent asset (same owner) → `FAILED: SUPERSEDED`, `published = false`, key set revoked. **Sweep:** spec §8 cleanup list.

- [ ] **Step 1: failing tests:** `TestModerated_AllApproved_ReadyWithOutputHash`, `_SomeRejected_ReadyWithApprovedOnly`, `_AllRejected_Failed`, `_ErrorVerdict_StaysPending`, `_OldAttempt_Ignored`; `TestIssueRender_BindsEveryField` (asset id, version, content hash, preview hash, sources with sha256, renderer build, watermark policy, rendered_at), `_Duplicate_OneReceipt`, `_EvidenceOff_NoReceipt`, `_Unpublished_BeforeIssue_NoReceipt`, `_SecretsNotInReceipt` (workflow fixture); `TestSupersede_ChildSealed_ParentPreviewsFailedAndUnpublished`, `TestSupersede_RevokesKeys`, `TestSupersede_OtherOwnerParent_Untouched`; `TestSweep_PendingPages_AskedAgain`, `_StuckRendering_RequeuedMax3`, `_SelectingOver24h_Expired`, `_CandidatesDeletedAfterSelection`, `_OldAttemptObjectsDeleted`, `_ViewsOlderThan90Days_Deleted`; pytest `test_preview_kind_routes_to_preview`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./...`; ai-service moderation pytest in its container).
- [ ] **Step 5:** commit `feat(asset-service): moderate previews, supersede old versions, sign the publish receipt`.

### Task C4: Routes, keys, serving, admin disable

**Files:** Create `internal/handler/preview_handler.go` + test, `internal/redisx/previews.go` + test. Modify `scripts/go-test.sh` (`WITH_REDIS`), `preview_usecase.go`, `asset_handler.go`, `main.go`, `api/openapi.yaml`, `HANDOVER.md`, `services/api-gateway/internal/proxy/proxy.go` + tests.

**Interfaces:**
```go
type PreviewGrant struct { AssetID, PreviewID, ContentHash, Resource string; Attempt int }
func (k *PreviewKeys) Issue(ctx context.Context, g PreviewGrant, ttl time.Duration) (string, error) // SET key + SADD set (EXPIRE both)
func (k *PreviewKeys) Check(ctx context.Context, token string) (*PreviewGrant, error)
func (k *PreviewKeys) RevokeAll(ctx context.Context, previewID string) error
func (u *PreviewUsecase) Publish(ctx context.Context, owner, assetID, previewID uuid.UUID, outputHash, labels string) (*entity.Preview, error) // 409 PREVIEW_CHANGED
func (u *PreviewUsecase) Disable(ctx context.Context, moderator, previewID uuid.UUID, reason string) error
func (u *PreviewUsecase) Session(ctx context.Context, viewer *uuid.UUID, assetID, previewID uuid.UUID) (token string, exp time.Time, err error) // writes a preview_views row
func (u *PreviewUsecase) Page(ctx context.Context, viewer *uuid.UUID, assetID, previewID uuid.UUID, n int, size, token string) ([]byte, error)
```
Routes: spec §7 preview rows. Access = `viewable()` plus moderators; guests see only published, READY previews. Rate limits: sessions 30/min, pages 600/min per account or IP (IP only in memory), create 20/day. Publish computes `public_graph` for the chosen labels and `preview_hash`, sets `published`, and enqueues `receipt` in one transaction. Unpublish, delete and disable revoke the key set after the row changes. Gateway: `api.Post("/assets/:id/preview-sessions", cfg.OptionalAuth, asset)` before the `/assets/*` RequireAuth block; MCP allowlist unchanged.

- [ ] **Step 1: failing tests:** `TestPreviewKeys_IssueCheckRevokeAll` and `_ExpiredGone` against a real Redis (`WITH_REDIS=1 bash scripts/go-test.sh asset-service ./internal/redisx`: the script gains a throwaway `redis:7-alpine` and `TEST_REDIS_URL`, like `WITH_RABBIT`; skipped without it); usecase tests use an in-memory fake of the same interface, `TestPages_KeyAfterDisable_403`, `_KeyAfterUnpublish_403`, `_KeyOtherPreview_403`, `_KeyOldAttempt_403`, `_Expired_403`; matrix {guest, stranger, owner, entitled buyer, moderator} × {listed, unlisted, frozen, unpublished, disabled, superseded} × {list, session, thumb, lg} as one table test; `TestSession_LogsAccountOrGuestSession_NoIP` (columns of the row); `TestPublish_WrongOutputHash_409`, `_GenericLabels_PublicGraphHasNoNames`, `_EnqueuesReceipt`; `TestDisable_ReasonLength`, `_RecordsAdminAndTime`; headers on every page response; `TestRoute_PreviewOptions_NotShadowedByID`; `TestPreviewRoutes_FlagOff_404`; gateway: guest POST reaches asset-service, MCP token refused on the new route, guard test unchanged otherwise.
- [ ] **Step 2–4:** FAIL → implement → PASS (asset-service `./...`, `bash scripts/go-test.sh api-gateway ./...`).
- [ ] **Step 5:** commit `feat(asset-service): preview routes, revocable page keys and serving`.

### Task C5: Web preview, seller review, admin disable

**Files:** Create `apps/web/lib/previews.ts` + test, `app/components/marketplace/{AssetPages,WorkflowGraph,PreviewManager}.tsx` + tests. Modify `PreviewPanel` in `ui.tsx` (tabs **Pages**, **Workflow**), `AssetDetailsView.tsx`, `AssetUpdateView.tsx` (manager next to `AssetImagesManager`), `AssetPreviewWatermarkView.tsx`, the admin asset drawer.

**Behaviour:** buyer tabs appear only with a published preview; the viewer gets a key on open and renews it at 80 % of its life; a 403 renews once silently, then shows a message; the note under the viewer is permanent (VN "Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình." / EN "This preview is watermarked. Watermarks and download limits cannot stop screenshots or screen recording."). Seller: options → create → candidate grid with **nothing ticked**, counter "n / 12", confirm → status → review every rendered page or the whole diagram with a names/generic switch → publish with a confirmation dialog that names what becomes public → unpublish; readable text for every code of spec §8; "superseded by version n" notice; the D-2 note for raw HTML bundles. WorkflowGraph: SVG from positions, text only (no `dangerouslySetInnerHTML` in the file), plus a node list for keyboard and screen readers. Admin drawer: "Disable preview" with a 5–500 char reason.

- [ ] **Step 1: failing tests:** tabs only with a published preview; key renewed at 80 %; 403 ⇒ one silent renewal then a message; every error code has VN and EN text (loop); note always visible; candidates start unticked, a 13th tick refused, confirm sends exactly the ticked paths; publish sends the reviewed `output_hash` and labels after the dialog; generic mode shows no node name; 300-node workflow renders as text; no `dangerouslySetInnerHTML` in `WorkflowGraph.tsx` (source read in the test); admin disable needs 5–500 chars.
- [ ] **Step 2–4:** FAIL → implement (`frontend-design`, `impeccable`) → PASS (`npx vitest run lib app/components/marketplace app/components/admin app/components/presentation`, `npx tsc --noEmit -p .`, `npx eslint` on changed files); browser check light, dark, 375 px.
- [ ] **Step 5:** commit `feat(web): watermarked previews with seller review and confirmation`.

### Task C6: Local end-to-end and close

- [ ] p3e2e stack with `PREVIEW_ENABLED=true EVIDENCE_ENABLED=true`, ai-service with the real NSFW model (`COMPOSE_PROFILES=worker,chain,ai`), rebuilt asset-service, gateway, ai-service.
- [ ] `test/e2e/e2e_preview.py`: image pack zipped on Windows (incl. an SVG renamed `.png`, a bomb header, a 6 MB image) and an n8n bundle with 12 planted secrets → options → create → candidates, none selected → select 12 + confirm → `MODERATING` → `READY` → publish with the reviewed hash (wrong hash 409) → `P1_RENDER` anchored on Anvil, `verify_asset.mjs` VERIFIED, receipt binds every required field → guest key, thumb and lg (headers) → no planted secret in API, DB row, receipt or worker logs → **Redis revocation:** disable with a live key ⇒ 403 and the set empty; unpublish/publish again ⇒ old key 403 → **stale job:** re-queue a render while the first attempt runs ⇒ only the newer attempt's pages → **NSFW failure:** `docker stop p3e2e-ai-service-1`: preview stays `MODERATING` and private, start ⇒ READY → **version change:** upload a child version ⇒ parent previews `SUPERSEDED`, keys 403 → view rows hold no IP → guest key endpoint rate limit 429.
- [ ] Browser: seller flow and buyer tabs, light/dark/375 px, no console errors.
- [ ] Regression: asset-service `./...`, gateway, mcp-server, `go-imaging`, ai-service moderation tests, web full suite, E2E p3/p4/p6/p7 + `e2e_evidence.py` + `e2e_images.py`, p5 last.
- [ ] Recovery drill: `PREVIEW_ENABLED=false` ⇒ preview routes 404 and Part B responses unchanged; the Part B image runs on the 0019 schema.
- [ ] ADR-064 addendum for Part C (Proposed); HANDOVER rows for the queue, actions, object keys, key sets and sweep; `graphify update .`; commit.

**STOP C.** Report the E2E run, revocation, stale-job, NSFW-failure and version-change results, the secret-leak checks, render time and asset-worker peak for 12 images, test totals, deploy order and the flag. Wait for approval before Part D.

## Deploy notes (for later, not part of this approval)

1. ai-service (kind `preview`), then migration 0019 (additive), asset-service + asset-worker with `PREVIEW_ENABLED=false`, then the gateway, then web.
2. No new secret.
3. Turn `PREVIEW_ENABLED` on; nothing renders until a seller asks.

## Rollback

`PREVIEW_ENABLED=false` hides every preview route and UI at once; rows and objects stay private. Moderators disable single previews. The Part B image runs on the 0019 schema. The down migration drops the four tables; objects under `previews/` are then removed by hand.
