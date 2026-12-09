# PE-1 Verified Evidence and Static Preview: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session). The owner does not want subagents. Steps use checkbox (`- [ ]`) syntax.
>
> **Status: Part A approved 01/12/2026 (D-11). Parts B to E are NOT approved.** Stop at the end of every Part and wait for approval. S-5, S-6, S-7 are deferred.

**Goal:** Replace false verification claims with per-check, signed, anchored evidence, and give sellers a watermarked static preview of images, n8n workflows and PDFs.

**Architecture:** asset-worker gains an evidence job and a preview job on a new queue; receipts are Ed25519 JWS in an append-only hash chain, anchored through the existing `anchor.requested` flow; PDF pages are rendered by a secret-less `pdf-renderer` sidecar built from the same image. asset-service serves public read endpoints; the web app verifies everything in the browser.

**Tech Stack:** Go 1.26 toolchain, Fiber v2, pgx/sqlc, golang-migrate, RabbitMQ, MinIO, Python 3.11 (ai-service), Next.js 14, viem, Vitest, Node stdlib script. New in Part D only: `github.com/klippa-app/go-pdfium` (≥ v1.21.5), `github.com/tetratelabs/wazero` (v1.12.0).

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md`

## Global Constraints

- No smart contract change. No edit under `contracts/`, `services/blockchain-service/`, `services/mcp-server/`, `services/escrow-service/`, `services/dispute-service/`.
- No staging or production deploy without explicit approval. Local stack passes first.
- No new dependency before Part D, and Part D only after G0 passes.
- Seller code is never executed. No seller byte is served unchanged on `provaspace.app`.
- Green only when `status = passed` and `coverage = full`. Coverage is capped at `partial` while the reference leaves out Prova's catalogue. No "n of n", no aggregate.
- Asset state machine, verdict mapping and listing rules do not change.
- Flags `EVIDENCE_ENABLED`, `PREVIEW_ENABLED`, `PREVIEW_PDF_ENABLED` default `false`. Part A has no flag.
- Errors wrapped `fmt.Errorf("usecase.X: %w", err)`; SQL parameterized; every new usecase file ≥ 80 % coverage.
- Go tests run in Docker: `bash scripts/go-test.sh asset-service ./...`. Vietnamese and English copy for every new string.
- Commits: Conventional Commits, one per task, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push unless the owner asks. `graphify update .` at the end of each Part.

## Review Focus

1. Existing assets on first deploy: `detection_report` has no `coverage` ⇒ report says what the old data supports and marks it as older data, never "passed". (Task 2)
2. Bundle made on Windows (backslash names) ⇒ same `file_root` in Go, browser and script, and preview finds its files. (Tasks 5, 11, 12)
3. ai-service down for hours ⇒ preview stays `MODERATING`, nothing leaks, the sweep finishes it later. (Task 13)
4. Seller publishes a new version while a preview of the old one is rendering ⇒ each preview stays bound to its own `content_hash`. (Task 12)
5. Browser without WebCrypto Ed25519 ⇒ `/verify` says it cannot check the signature and points to the script; it does not show success or failure. (Task 11)

## File map

| File | Responsibility |
|---|---|
| `packages/go-merkle/{merkle.go,merkle_test.go,go.mod}` | Merkle root and proofs (fourth user) |
| `services/asset-service/internal/evidence/{claims.go,jws.go,fileroot.go}` + tests | claim types, sign/verify, file root |
| `…/internal/entity/{evidence.go,preview.go}` | structs and constants |
| `…/internal/usecase/verification_usecase.go` | read model for the report |
| `…/internal/usecase/evidence_usecase.go` | evidence job, sweep |
| `…/internal/usecase/evidence_anchor.go` | batches, confirm, proofs |
| `…/internal/usecase/preview_usecase.go`, `preview_workflow.go`, `preview_paths.go`, `preview_session.go` | preview job, projection, name rules, tokens |
| `…/internal/repository/{evidence_repository.go,preview_repository.go}` | SQL by hand, like `draft_repository.go`, so `AssetRepository` fakes stay unchanged |
| `…/internal/handler/{verification_handler.go,preview_handler.go}` | routes |
| `…/internal/pdfclient/client.go`, `cmd/pdf-renderer/*` | Part D |
| `…/migrations/0018_evidence.*`, `0019_asset_previews.*` | schema |
| `packages/go-imaging/watermark.go` | burned-in watermark |
| `packages/go-filescan/clamd.go` | `Version` |
| `services/ai-service/app/similarity/detection/{engine,consumer}.py`, `app/moderation/consumer.py` | coverage, kind `preview` |
| `apps/web/lib/{verification.ts,evidenceVerify.ts,bundleHash.ts,previews.ts}` | clients and in-browser checks |
| `apps/web/app/components/marketplace/{VerificationReport,AssetPages,WorkflowGraph,PreviewManager}.tsx` | UI |
| `apps/web/app/components/shared/{AssetVerifyView,EvidenceSection,FileCheck}.tsx` | `/verify` |
| `scripts/verify_asset.mjs` | independent check, Node stdlib only |

---

# Part A: honest reporting (no flag, no migration)

### Task 1: Coverage in the detection event

**Files:** Modify `services/ai-service/app/similarity/detection/engine.py`, `consumer.py`. Test: `app/similarity/tests/test_detection_consumer.py`, `test_engine_coverage.py`.

**Interfaces:** Produces `summary.coverage` exactly as in spec §7; `ScanResult.files_total: int`; `level == ""` when nothing was compared.

- [ ] **Step 1: failing tests**

```python
def test_zero_compared_is_none_and_level_empty():   # 11 png files
    out = handle_asset_uploaded(EVENT, engine_with(compared=0, skipped={"not_source_ext": 11}), fetch=ok)
    c = out["summary"]["coverage"]
    assert (out["verdict"], out["level"], c["status"]) == ("PASS", "", "none")
    assert c["files_total"] == 11 and c["files_compared"] == 0
    assert c["reference"] == {"name": "research-corpus", "documents": 15429, "contains_prova_assets": False}

def test_budget_spent_is_partial():  ...  # partial=True -> status "partial"
def test_all_files_compared_is_full(): ... # 2 of 2 -> "full", level kept
def test_unsupported_files_make_partial(): ... # 1 compared, 3 skipped -> "partial"
def test_error_verdict_has_no_coverage(): ... # ERROR payload unchanged
```

- [ ] **Step 2:** `cd services/ai-service && pytest app/similarity/tests -q` → the new tests FAIL.
- [ ] **Step 3:** `files_total` counts every non-directory zip entry. `documents` = `len(engine.qe.docs)`. `contains_prova_assets` is a constant `False` with a comment naming VS-1. Verdict logic untouched.
- [ ] **Step 4:** same command → PASS; `ruff check` clean.
- [ ] **Step 5:** commit `feat(ai-service): report similarity coverage and never call zero comparison safe`.

### Task 2: Verification read model and endpoint

**Files:** Create `internal/entity/evidence.go`, `internal/usecase/verification_usecase.go`, `internal/handler/verification_handler.go` + tests. Modify `internal/entity/asset.go` (drop `DetectionLevel` from `PublicAsset`/`Public()`), `internal/handler/asset_handler.go` (routes, `Usecases.Verification`), `main.go`, `api/openapi.yaml`.

**Interfaces:**
- Produces:
```go
type CheckStatus string // passed attention failed not_covered not_run
type Coverage string    // full partial none
type Check struct { ID string; Status CheckStatus; Coverage Coverage; Checked map[string]int64; Skipped map[string]int64;
    Reference map[string]any; Tool map[string]string; PerformedAt *time.Time; DoesNotProve []string; Legacy bool; ReceiptID *uuid.UUID } // JSON names: spec §6
type Verification struct { AssetID uuid.UUID; ContentHash, FileRoot string; FileCount int; EvidenceStatus string; Checks []Check; NotChecked []string; Receipts []ReceiptSummary }
func (u *VerificationUsecase) Get(ctx context.Context, viewer *uuid.UUID, moderator bool, id uuid.UUID) (*Verification, error)
func similarityCheck(report json.RawMessage) Check // also used by Task 8
```
- Visibility reuses the rule behind `GET /assets/:id` (call the same usecase function; do not copy it).

- [ ] **Step 1: failing tests** (`verification_usecase_test.go`)

```go
TestSimilarityCheck_ZeroCompared_NotCovered        // Status not_covered, Coverage none, never passed
TestSimilarityCheck_AllComparedNoMatch_PassedButPartial // reference without Prova assets caps coverage at partial
TestSimilarityCheck_Suspects_Attention
TestSimilarityCheck_LegacyReport_DerivedAndMarked   // files_scanned 0, files_skipped 18 -> Legacy true, of_files 18
TestVerification_Unlisted_StrangerGets404           // ErrNotFound
TestVerification_AlwaysListsNotChecked              // the 8 ids of spec §3, in order
TestPublicAsset_DetectionLevelAbsent                // json has no "detection_level"
```

Rule pinned here: while `contains_prova_assets` is false, `similarity_reference` never has coverage `full`.

- [ ] **Step 2:** `bash scripts/go-test.sh asset-service ./internal/usecase -run 'Verification|SimilarityCheck|PublicAsset'` → FAIL.
- [ ] **Step 3:** implement; before Part B: `integrity`, `malware`, `archive`, `catalogue_bundle` come from stored facts with `Legacy: true`, `catalogue_files` is `not_run`, `evidence_status: "unavailable"`.
- [ ] **Step 4:** PASS; handler test `TestVerificationRoute_Guest_200Listed`.
- [ ] **Step 5:** commit `feat(asset-service): per-check verification report, stop publishing detection level`.

### Task 3: Web report and claim cleanup

**Files:** Create `apps/web/lib/verification.ts`, `marketplace/VerificationReport.tsx` + tests, `apps/web/lib/claims.test.ts`. Modify every row of the spec §10 claims table: `AssetDetailsView.tsx`, `ui.tsx` (`trustChecks`, `pipelineSteps`, stage text), `AssetMarketplaceView.tsx`, `UploadAssetView.tsx`, `landing/{TrustSection,StatTicker,DocsView,McpPage}.tsx`, their tests.

**Interfaces:** Consumes `GET /assets/:id/verification`. Produces `useVerification(id)`, `<VerificationReport lang assetId />`, `checkTone(c: Check): 'good'|'info'|'warn'|'bad'|'muted'`.

- [ ] **Step 1: failing tests**

```ts
expect(checkTone({ id: 'similarity_reference', status: 'passed', coverage: 'partial' })).toBe('info');
expect(checkTone({ id: 'similarity_reference', status: 'not_covered', coverage: 'none' })).toBe('muted');
expect(checkTone({ id: 'malware', status: 'passed', coverage: 'partial' })).toBe('info');
expect(checkTone({ id: 'malware', status: 'passed', coverage: 'full' })).toBe('good');
// VerificationReport: "0 / 11", the does-not-prove list, the not-checked block, retry on error, status text next to colour
// claims.test.ts: read every .tsx/.ts under app/ and lib/ except itself, none contains: '4/4 ', 'Verified source code', 'Mã nguồn có kiểm chứng', 'AI originality check', 'Compared against the catalogue',
// 'So với toàn bộ kho', 'SHA-256 + IPFS', 'AI-checked for originality', 'kiểm tra trùng lặp bằng AI'
```

- [ ] **Step 2:** `cd apps/web && npx vitest run` → FAIL.
- [ ] **Step 3:** implement. VN copy: duplicate card title "Đối chiếu trùng lặp", body "Chặn gói giống hệt một tài sản khác trên Prova. So sánh mã chỉ áp dụng cho ngôn ngữ được hỗ trợ; phạm vi ghi trong báo cáo của từng tài sản."; malware body "ClamAV quét gói khi tải lên và loại gói bị phát hiện. Điều này không chứng minh mã là an toàn."; stage "Nền tảng ký xác nhận gói đã qua quy trình tải lên"; marketplace title "Mã nguồn có bằng chứng kiểm tra được,". Invoke `frontend-design` and `impeccable` before the component.
- [ ] **Step 4:** Vitest, `tsc`, eslint clean; check light, dark and 375 px in the browser.
- [ ] **Step 5:** commit `fix(web): replace the hard-coded 4/4 report with the real per-check report`.

### Task 4: Mobile line

**Files:** Modify `apps/mobile/lib/features/project/presentation/project_detail_screen.dart` (remove the `kiểm tra trùng` fragment), `marketplace_preview.dart`, `market_repository.dart` (drop the field); tests.

- [ ] **Step 1:** widget test `project detail never prints detection level` → FAIL → remove → PASS (`flutter test`).
- [ ] **Step 2:** commit `fix(mobile): drop the misleading duplicate-check label`.

**STOP A.** Report: screenshots before/after, test counts, list of replaced claims. Wait.

---

# Part B: evidence

### Task 5: Merkle package, file manifest, file root

**Files:** Create `packages/go-merkle/*`, `internal/evidence/fileroot.go` + tests. Modify `internal/usecase/zip.go` (`ZipInfo.Files []FileEntry`), `services/asset-service/{go.mod,Dockerfile}` (COPY and replace), `.github/workflows/ci.yml` (package matrix entry). `.dockerignore` already allows `packages/`.

**Interfaces:**
```go
// go-merkle: copied semantics of job-service/internal/usecase/merkle.go; the three service copies stay (closed modules)
func RootAndProofs(hashes [][]byte) (root []byte, proofs [][]Step); func Verify(hash []byte, proof []Step, root []byte) bool; type Step struct{ Hash []byte; Left bool }
type FileEntry struct { Path string; Size int64; SHA256 [32]byte } // raw entry name
func FileRoot(files []FileEntry) [32]byte                          // spec §5
```

- [ ] **Step 1: failing tests:** `TestInspectZip_ContentHashUnchanged` (three golden vectors recorded from today's code before editing), `TestFileRoot_GoldenVector` (three files, one with a backslash name; expected hex stored in `internal/evidence/testdata/fileroot.json`, reused by Task 11), `TestFileRoot_BackslashName_UsesRawName`, `TestMerkle_MatchesJobServiceVectors` (n = 1…33).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement; hash inside the existing read loop, no second pass. **Step 4:** PASS. **Step 5:** commit `feat(asset-service): file manifest and Merkle file root`.

### Task 6: Migration 0018 and repository

**Files:** Create `migrations/0018_evidence.{up,down}.sql`, `internal/repository/evidence_repository.go` + integration test.

**Interfaces:**
```go
type EvidenceRepository interface {
  SaveFiles(ctx context.Context, assetID uuid.UUID, files []evidence.FileEntry) error // replace, one tx
  Append(ctx context.Context, assetID uuid.UUID, build func(prev []byte, seq int) (Receipt, error)) (Receipt, error) // advisory lock per asset
  Find(ctx context.Context, assetID uuid.UUID, level, contentHash, dedupe string) (*Receipt, error)
  List(ctx context.Context, assetID uuid.UUID) ([]Receipt, error)
  CatalogueMatches(ctx context.Context, assetID, ownerID uuid.UUID, minSize int64, commonOwners int) (CatalogueStats, error)
  MissingEvidence(ctx context.Context, limit int) ([]uuid.UUID, error)
}
type CatalogueStats struct { FilesChecked, MatchedFiles, MatchedBytes, CommonIgnored, AssetsCompared int64; MatchedAssets []uuid.UUID }
```
- `dedupe` is the on-chain id for L1, empty for L2, preview id for P1; stored in a `dedupe TEXT NOT NULL DEFAULT ''` column with UNIQUE(`asset_id`,`level`,`content_hash`,`dedupe`).

- [ ] **Step 1: failing integration tests:** `TestEvidence_Append_20Concurrent_OneChain`, `TestEvidence_UpdateOrDelete_Refused`, `TestCatalogueMatches_CommonAtFiveOwners_Ignored`, `…_OwnAssets_Excluded`, `…_SoftDeleted_Excluded`, `…_Under64Bytes_Excluded`, `TestDown_WithRows_Refused`, `TestDown_Empty_OK`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`bash scripts/go-test.sh asset-service ./internal/repository`). **Step 5:** commit.

### Task 7: Sign and verify

**Files:** Create `internal/evidence/{claims.go,jws.go}` + tests. Modify `internal/config/config.go`, `scripts/gen-receipt-key.sh` (`--evidence`), `.env.production.example`, compose env.

**Interfaces:** `func Sign(priv ed25519.PrivateKey, c Claims) (string, error)`, `func Verify(keys map[string]ed25519.PublicKey, raw string) (*Claims, error)`, `func EventHash(prev []byte, jws string) [32]byte`, `func ParsePrivate(b64 string) (ed25519.PrivateKey, error)`. Keys parsed with `goauth.ParseReceiptPublicKeys`, kid with `goauth.ReceiptKeyID`.

- [ ] **Step 1: failing tests:** `TestVerify_AlgNone_Refused`, `_HS256WithPublicKey_Refused`, `_WrongTyp_Refused`, `_UnknownKid_Refused`, `_RotatedKey_StillVerifies`, `_EachFieldTampered_Refused` (loop), `TestEventHash_GoldenVector` (stored in `testdata/eventhash.json`), `TestConfig_ProductionEvidenceWithoutKey_Fails`, `TestConfig_APIProcessNeverLoadsSigningKey`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit `feat(asset-service): evidence receipts`.

### Task 8: Evidence job

**Files:** Create `internal/usecase/evidence_usecase.go` + test. Modify `integrity_usecase.go` (extract `openOriginal` so both jobs share decrypt, hash and scan), `worker_usecase.go` (after a successful seal enqueue `asset.evidence`; sweep), `status_usecase.go` (`ApplyRegistry` enqueues when `EvidenceEnabled`), `queue/consumer.go` (`PreviewQueue = "asset-worker.preview"`), `queue/rabbitmq.go` (declare it on every connection with keys `asset.evidence`, `asset.preview`), `cmd/asset-worker/main.go`, `packages/go-filescan/clamd.go` (`func (c *Clamd) Version(ctx context.Context) (string, error)` using `zVERSION\0`).

**Interfaces:** `TopicAssetEvidence = "asset.evidence"`, `TopicAssetPreview = "asset.preview"`; `func (u *EvidenceUsecase) Handle(ctx context.Context, payload []byte) error`; `func (u *EvidenceUsecase) Sweep(ctx context.Context) (int, error)`.

- [ ] **Step 1: failing tests:** `TestEvidence_Sealed_IssuesL1AndL2`, `TestEvidence_Redelivered_NoSecondReceipt`, `TestEvidence_HashMismatch_FailedReceiptAndNoStatusChange`, `TestEvidence_ScannerDown_RetriesNoReceipt`, `TestEvidence_KEKError_RetriesNoReceipt`, `TestEvidence_CatalogueMatch_AttentionOnly`, `TestEvidence_Registered_NewL1WithOnchain`, `TestSweep_Backfills20PerTick`, `TestEvidence_FlagOff_NothingEnqueued`, `TestJobRoutingKeys_Pinned` (extend the existing pin), `TestClamdVersion_Parses`.
- [ ] **Step 2–4:** FAIL → implement → PASS; existing `integrity_usecase_test.go` unchanged and green.
- [ ] **Step 5:** commit `feat(asset-service): evidence job with rescan, manifest and catalogue file check`.

### Task 9: Anchoring

**Files:** Create `internal/usecase/evidence_anchor.go` + test. Modify `evidence_repository.go`, `cmd/asset-worker/main.go` (ticker), `main.go` (bind `anchor.confirmed`, `anchor.failed` on `asset-service.status`), config (`EVIDENCE_ANCHOR_INTERVAL` 10m, retry 30m).

- [ ] **Step 1: failing tests** (ported from job-service `chain_usecase_test`): `TestAnchor_ForeignBatch_Ignored`, `_RootMismatch_Ignored`, `_Failed_RequestedAgain`, `_DuplicateConfirm_NoChange`, `_NoReceipts_NoBatch`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit. Deploy note in the commit body: bind before publish (HANDOVER rule 30).

### Task 10: Public endpoints

**Files:** Modify `verification_usecase.go` (prefer the latest receipts), `verification_handler.go`, `main.go`, `openapi.yaml`.

**Interfaces:** the three GET routes of spec §7; `GET /assets/receipt-keys` is registered before `/:id`.

- [ ] **Step 1: failing tests:** `TestReceipts_PublicPayload_HasNoAccountIdsOrFileHashes` (assert on raw JSON), `TestReceipts_UnlistedStranger_404`, `TestReceiptKeys_JWKShape`, `TestVerification_WithReceipts_LinksReceiptID`, `TestRoute_ReceiptKeys_NotShadowedByID`, `TestVerification_MatchedAssetIds_ModeratorOnly`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 11: Independent verification

**Files:** Create `apps/web/lib/{evidenceVerify.ts,bundleHash.ts}`, `shared/{EvidenceSection,FileCheck}.tsx` + tests, `scripts/verify_asset.mjs` + `scripts/verify_asset.test.mjs`. Modify `AssetVerifyView.tsx`.

**Interfaces:** `verifyReceipts(list, keys, rpcUrl): Promise<ReceiptVerdict[]>` (`ok|pending|bad|unsupported`), `hashBundle(file: File, opts:{maxBytes: 200<<20}): Promise<{contentHash, fileRoot, files}>` (native `DecompressionStream('deflate-raw')`, incremental hashing in a Worker, no new dependency: viem's `sha256` for small inputs, WebCrypto otherwise). Script: `node scripts/verify_asset.mjs <asset-id> [--file bundle.zip] [--api URL] [--rpc URL] [--anchor 0x…]`, exit 0 verified, 1 failed, 2 could not check.

- [ ] **Step 1: failing tests:** golden vectors from Tasks 5 and 7 in both TS and the script; `recompressed zip ⇒ same content hash`; `one byte changed ⇒ mismatch`; `201 MB ⇒ refused with the script hint`; `no Ed25519 in WebCrypto ⇒ unsupported`; `zip64, encrypted or data-descriptor entries ⇒ clear error or correct result`; script: tampered JWS, missing receipt, wrong RPC root ⇒ exit 1.
- [ ] **Step 2–4:** FAIL → implement → PASS; run the script against the local stack and one Fuji anchor.
- [ ] **Step 5:** commit `feat(web): verify evidence and downloaded bundles independently`.

**STOP B.** Report: a full local run (upload → receipts → anchor tx on Fuji → script output), tamper results, resource numbers for a 500 MB bundle, regression suites. Local Fuji anchoring needs the owner's anchor key setting (staging and local share one key). Wait.

---

# Part C: preview (images and workflow)

### Task 12: Schema, states, names, options

**Files:** Create `migrations/0019_asset_previews.{up,down}.sql`, `internal/entity/preview.go`, `internal/repository/preview_repository.go`, `internal/usecase/{preview_usecase.go,preview_paths.go}` + tests.

**Interfaces:** `func NormalizeEntry(name string) (string, bool)`, `func (u *PreviewUsecase) Options(ctx, owner, assetID uuid.UUID) ([]PreviewOption, error)`, `Create`, `Publish`, `Unpublish`, `Delete`, `Disable`, `Handle(ctx, payload)`, `Sweep(ctx)`.

- [ ] **Step 1: failing tests:** `TestNormalizeEntry` table (`a\b.png`→`a/b.png`; `/etc/x`, `C:\x`, `..\x`, `a/../b`, NUL, `A.png`+`a.png` collision), `TestPreview_Create_Twice_409`, `TestPreview_StateTable`, `TestPreview_HashMismatch_Failed`, `TestPreview_NewVersionDuringRender_BoundToOwnHash`, `TestSweep_StuckRendering_RequeuedMax3`, `TestDelete_RemovesObjects`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 13: Images, watermark, moderation

**Files:** Create `packages/go-imaging/watermark.go` + test. Modify `preview_usecase.go`, `services/ai-service/app/moderation/consumer.py` (`KINDS = ("asset", "job", "preview")`) + test, `main.go` (bind `image.moderated.preview`).

**Interfaces:** `func Watermarked(data []byte, label string) (thumb, large Variant, err error)` (same caps as `Gallery`); object keys `previews/<preview_id>/<n>-{thumb,lg}.jpg` in `asset-media`.

- [ ] **Step 1: failing tests:** `TestWatermarked_PixelsDiffer_InEveryQuadrant`, `_SameCapsAsGallery`, `_DeterministicBytes`; `TestPreview_Images_Max12_SkippedCounted`, `TestPreview_PendingPage_NeverServed`, `TestPreview_AllRejected_Failed`, `TestPreview_ModelDown_StaysModerating`, `TestSweep_PendingPages_AskedAgain`, `TestPreview_Ready_IssuesP1Receipt`; pytest `test_preview_kind_routes_to_preview`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 14: Workflow projection

**Files:** Create `internal/usecase/preview_workflow.go` + test.

**Interfaces:** `func ProjectWorkflow(raw []byte) (Graph, error)`; `type Graph struct{ Nodes []Node; Edges []Edge }` built field by field.

- [ ] **Step 1: failing tests:** `TestProjectWorkflow_SecretsNeverAppear` (fixture with 12 planted secret strings in every forbidden field; assert none is a substring of the JSON output, the DB row or captured logs), `_Over300Nodes`, `_Over2MB`, `_BadType_Refused`, `_BidiStripped`, `_NotN8n_NotPreviewable`, `_DanglingEdge_Dropped`.
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 15: Sessions, serving, routes

**Files:** Create `internal/usecase/preview_session.go`, `internal/handler/preview_handler.go` + tests. Modify `asset_handler.go`, `services/api-gateway/internal/proxy/proxy.go` (one route before the wildcard), gateway tests, `openapi.yaml`.

**Interfaces:** `func (s *Sessions) Issue(ctx context.Context, previewID uuid.UUID, account *uuid.UUID, ip string) (token string, exp time.Time, err error)`, `func (s *Sessions) Check(token string, previewID uuid.UUID, now time.Time) error`.

- [ ] **Step 1: failing tests:** token expired, forged, truncated, other preview, replay after expiry; matrix {guest, stranger, owner, entitled buyer, moderator} × {listed, unlisted, frozen, unpublished, disabled} × {list, thumb, lg}; `TestSession_StoresNoRawIP`; headers on `lg` (`private, no-store`, `nosniff`, CSP); gateway: guest POST reaches asset-service, MCP token still refused (guard test passes unmodified except for the new public route).
- [ ] **Step 2–5:** FAIL → implement → PASS → commit.

### Task 16: Web preview

**Files:** Create `apps/web/lib/previews.ts`, `marketplace/{AssetPages,WorkflowGraph,PreviewManager}.tsx` + tests. Modify `PreviewPanel` in `ui.tsx`, `AssetDetailsView.tsx`, `AssetUnlistView.tsx`, `AssetPreviewWatermarkView.tsx`, `lib/adminQuery.ts`, admin list (disable).

- [ ] **Step 1: failing tests:** tabs only when previews exist; token renewed at 80 %; 403 ⇒ one silent renewal then a message; every error code has VN and EN text (loop over the list); disclaimer always visible; raw HTML asset shows the D-2 note; workflow renders 300 nodes as text (no `dangerouslySetInnerHTML` in the file); keyboard and focus.
- [ ] **Step 2–4:** FAIL → implement (`frontend-design`, `impeccable`) → PASS; browser check light, dark, 375 px.
- [ ] **Step 5:** commit.

**STOP C.** Report with an E2E run `test/e2e/e2e_preview.py` (upload image pack and n8n bundle → preview → moderation → publish → guest views → unlist hides). Wait.

---

# Part D: PDF (only after G0)

### Task 17: G0 gate

- [ ] **Step 1:** owner confirms S-7. Then run the probe once on the VPS as in spec §9.6; remove every file.
- [ ] **Step 2:** write the numbers into spec §9.6. Pass ⇒ continue. Fail ⇒ stop, report alternatives, close Part D.

### Task 18: `pdf-renderer`

**Files:** Create `cmd/pdf-renderer/{main.go,child.go,server.go}` + tests, `testdata/pdf/*` (the 13 probe fixtures, generated by a checked-in script), `NOTICE`. Modify `go.mod` (`go 1.26.0`, two dependencies), `Dockerfile` (third binary), `docker-compose.yml` (service in profiles `worker`, `full`; network `render` with `internal: true`; asset-worker on `default` and `render`), `docker-compose.prod.yml` (limits of spec §9.5), `docker-compose.images.yml` (image reuse, `build: !reset null`), ADR-003 addendum line.

**Interfaces:** HTTP as in spec §9.5. Child: `pdf-renderer child <pages> <width>`, PDF on stdin, JSON on stdout, empty environment except `GOMEMLIMIT=150MiB GOGC=50` and the cache path.

- [ ] **Step 1: failing tests:** `TestChild_HostFilesystem_NotReachable` (opens an existing host path by name; must fail), `TestRender_Fixtures` (table: file → status/code), `TestServer_SecondRequest_503`, `TestServer_Deadline_KillsChild_ParentAlive`, `TestServer_20HostileInARow_StillHealthy`, `TestCache_Tampered_Refused`, `TestChild_EnvHasNoSecrets`.
- [ ] **Step 2–4:** FAIL → implement → PASS in Docker with `--memory 768m --cpus 0.5`.
- [ ] **Step 5: container isolation test** `scripts/test-pdf-renderer-isolation.sh`: from inside the container network, connections to postgres, redis, minio, rabbitmq, `169.254.169.254`, `1.1.1.1` and DNS must all fail; root filesystem write must fail; effective capabilities empty.
- [ ] **Step 6:** `govulncheck` (Go 1.26 latest patch) 0 reachable; licence list checked against NOTICE. Commit.

### Task 19: PDF strategy

**Files:** Create `internal/pdfclient/client.go` + test. Modify `preview_usecase.go`, `packages/go-imaging/watermark.go` (accept decoded JPEG), config (`PDF_RENDERER_URL`, `PREVIEW_PDF_ENABLED`).

- [ ] **Step 1: failing tests:** `TestPDF_Pages_Min5And20Percent`, `TestPDF_AnswerOversized_Refused`, `TestPDF_AnswerNotJPEG_Refused`, `TestPDF_RendererDown_RendererOff_ImagesStillWork`, `TestPDF_Encrypted_Code`, `TestPDF_FlagOff_NotOffered`, `TestPDF_MetricsStored`.
- [ ] **Step 2–5:** FAIL → implement → PASS → E2E with a real PDF → commit.

**STOP D.** Report measured CPU and RAM on the local stack and the isolation test output. Wait.

---

# Part E: close

### Task 20: Documents and full regression

**Files:** `docs/decisions/064-verified-evidence-static-preview.md`, `services/asset-service/HANDOVER.md`, `RUNBOOK.md`, `api/openapi.yaml`, `docs/runbooks/deploy.md`, `CLAUDE.md` + `AGENTS.md` (one line), `docs/planning/verified-marketplace/01-decision-log.md`, `monitoring/` (queue depth, failures by code, renderer restarts).

- [ ] **Step 1:** write the documents; every claim cites a test or a transaction.
- [ ] **Step 2:** full regression: all Go services, ai-service, web, mobile, contracts (`git diff --stat origin/main -- contracts` empty), asset/escrow/dispute/job/MCP E2E, x402 tests, `gosec`, `govulncheck`.
- [ ] **Step 3:** k6 list/detail compared with ADR-057 numbers (within 10 %).
- [ ] **Step 4:** `graphify update .`; commit. **STOP E:** ask about push, PR and staging, each separately.

## Dependencies

| Item | Added in | Note |
|---|---|---|
| `packages/go-merkle` (ours) | Task 5 | replaces no existing copy |
| `go-pdfium`, `wazero` | Task 18 | after G0; `go` 1.26.0 |
| Everything else | none | viem, WebCrypto, Node stdlib, `x/image` already present |

Part order: A → B → C → D → E. C needs B only for the P1 receipt (Task 13 last test). D needs C.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Canonical hash changes by accident | low | golden vectors recorded before editing `zip.go` (Task 5) |
| Evidence job slows uploads | low | own queue, prefetch 1, measured at STOP B |
| Backfill load | low | 20 per 10 min, 8 assets on staging |
| Public sees a less flattering report | certain | intended (D-7); sellers told in release notes |
| PDF memory on the VPS | medium | 768 MiB cap, one at a time, G0, own flag |
| New CVE in PDFium | high over a year | monthly bump, isolation, flag off |
| go-pdfium API churn | medium | pinned, one file uses it |
| Shared anchor key between local and staging | medium | local anchoring only with the owner's setting |
| Open branches touch the same files | low | only `origin/main` based; rebase before each Part |

## Rollback

| Part | How | Data |
|---|---|---|
| A | revert the commits; not recommended (restores false claims) | none |
| B | `EVIDENCE_ENABLED=false`, then previous image | rows stay; down migration refuses while rows exist |
| C | `PREVIEW_ENABLED=false`; disable single previews by API | objects removed by sweep or left private |
| D | `PREVIEW_PDF_ENABLED=false`; remove the `pdf-renderer` service | none |
| Images | previous tag runs on the new schema (additive only) | none |

Recovery drill at STOP B and STOP D on the local stack: flags off, old image up, marketplace E2E green.
