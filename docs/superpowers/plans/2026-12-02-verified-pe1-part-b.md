# PE-1 Part B: Signed, Anchored Evidence: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session; the owner does not want subagents). Steps use checkbox (`- [ ]`) syntax.
>
> **Status: Approved 02/12/2026 (D-15) with B-1…B-6 as recommended.** Part A is approved (D-14, PR #134). This file replaces Tasks 5–11 of `2026-12-01-verified-pe1.md` and records what Part A changed. Parts C–E stay unapproved.

**Goal:** Every check in the report is backed by a receipt that Prova's worker signed, chained and anchored on Avalanche, and a buyer can check a downloaded bundle against it without trusting Prova.

**Architecture:** asset-worker gains an evidence job. It re-opens the sealed original, re-hashes it, rescans it, records the file list and signs two receipts (L1 integrity, L2 checks) into an append-only hash chain per asset. A ticker batches unanchored receipts into one Merkle root and publishes `anchor.requested`; blockchain-service anchors it as it does for escrow, dispute and job. asset-service serves receipts and keys. The web page and a Node script verify signature, chain, Merkle proof and the anchor transaction themselves.

**Tech Stack:** Go 1.26 toolchain, Fiber v2, pgx, golang-migrate, RabbitMQ, MinIO, ClamAV, Next.js 14 + viem, Node stdlib. **No new dependency.**

**Spec:** `docs/superpowers/specs/2026-12-01-verified-pe1-design.md` §3, §5, §6, §7 (receipt rows), §11, §12. Where this plan differs, the difference is listed in "Changes from the first plan".

## Global Constraints

- No change under `contracts/`, `services/blockchain-service/`, `services/mcp-server/`, `services/escrow-service/`, `services/dispute-service/`, `services/job-service/`, `services/api-gateway/`.
- No new Go module, npm package or Python package.
- `EVIDENCE_ENABLED` defaults to `false`. With the flag off, behaviour and responses are exactly Part A's.
- The asset state machine, verdicts, listing rules and the dispute rules do not change. A failed receipt is a finding to show, never a status change.
- Green only for `passed` + `full`. `similarity_reference` stays capped at `partial`. No total score.
- Every check keeps the Part A fields: `checked`, `skipped`, `not_checked` (never empty without full coverage), `evidence`, `does_not_prove`.
- Per-file hashes and account ids are never public. Public: content hash, file root, counts, check results, seller wallet (already public).
- The API process never loads the signing key; only asset-worker does.
- Errors wrapped `fmt.Errorf("X.Y: %w", err)`; SQL parameterized; new usecase files ≥ 80 % coverage; Go tests via `bash scripts/go-test.sh asset-service ./...`.
- Local tests anchor on **Anvil** only (p3e2e stack). No Fuji transaction and no staging deploy without the owner's approval.
- Copy in Vietnamese and English; `lib/claims.test.ts` and `test/claims_test.dart` stay green.
- One commit per task, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; `graphify update .` at the end; push only when the owner asks.

## Decisions the owner makes before code

| # | Question | Recommendation | If the other way |
|---|---|---|---|
| B-1 | Where do local tests anchor? | **Anvil** in the isolated p3e2e stack. The Fuji run happens at the staging deploy, which you approve separately | Using the staging anchor key from a laptop risks nonce clashes with staging |
| B-2 | Signing key | New Ed25519 pair `EVIDENCE_SIGNING_KEY` / `EVIDENCE_PUBLIC_KEYS`, separate from the MCP receipt key. Local: generated into the gitignored `.env`. Staging: a secret you add at deploy time | Sharing the MCP key would let one leak forge both kinds |
| B-3 | Malware coverage once the ClamAV and signature versions are stored | `full` when ClamAV read every byte and returned a version; `partial` on a heuristic or size limit. "Does not prove" still names unknown malware, backdoors, harmful logic | Keep `partial` forever: malware never turns green |
| B-4 | `catalogue_files` rules (spec §3) | Files ≥ 64 bytes; a hash in assets of ≥ 5 owners is "common" and ignored but counted; a match is `attention` with counts only; matched asset ids visible to moderators only; never changes status | Lower thresholds flag more shared boilerplate |
| B-5 | Backfill of existing assets | When the flag is on: 20 assets per 10-minute tick (decrypt, re-hash, ClamAV). Staging has 8 sealed assets | Off: old assets keep the Part A "derived from an older record" lines |
| B-6 | In-browser bundle check limit | 200 MB in the browser; larger bundles get the script command | Higher limits risk tab crashes on phones |

## Changes from the first plan

| First plan | Now | Why |
|---|---|---|
| New module `packages/go-merkle` (Dockerfile, go.mod, CI matrix) | Fourth copy of the 85-line Merkle file in `internal/evidence/merkle.go`, with the job-service vectors as a test | Smaller change; the three closed modules keep their copies anyway |
| Extract `openOriginal` from `integrity_usecase.go` | Call the existing `inspectOriginal` and let it also return the file list | It already decrypts, re-hashes and rescans |
| `VerificationUsecase` | Methods on `MarketUsecase` (Part A ruling) | Shares `viewable()` |
| `integrity` derived from stored facts | `not_run` until an L1 receipt exists (Part A ruling) | Recording a hash is not checking it |
| Browser Merkle and anchor check written from scratch | Reuse `apps/web/lib/verifyProof.ts` (leaf/node rule, tx sender and data checks) | Same scheme as order and case proofs |
| Fuji anchor at STOP B | Anvil at STOP B; Fuji at the staging deploy (B-1) | Shared anchor key |
| Admin view for receipts | Skipped | Receipts are public data; add when a dashboard needs it |
| — | Copy update: `/verify`, DocsView and README stop saying a downloaded file cannot be checked, once Task B7 ships | The Part A copy will become out of date |

## Review Focus

1. **Bundle zipped on Windows** (backslash names, mixed case): Go, browser and script give the same `file_root`; `content_hash` is unchanged from today (golden vectors recorded before editing). Owner: B1, B7.
2. **Redelivery and concurrency:** the same `asset.evidence` delivered twice, or 20 workers appending at once, gives one receipt per (asset, level, hash, dedupe) and an unbroken chain. Owner: B2, B4.
3. **Infrastructure down** (ClamAV, MinIO, KEK): retried, never a `failed` receipt. Only a real hash mismatch or a modified ciphertext gives `integrity: failed`. Owner: B4.
4. **Browser without Ed25519 in WebCrypto:** the page says it cannot check the signature and shows the script command, never success or failure. Owner: B7.
5. **An anchor result for someone else's batch** (escrow, dispute, job share the topic): ignored without error or requeue. Owner: B5.

## File map

| File | Responsibility |
|---|---|
| `services/asset-service/internal/evidence/{merkle.go,fileroot.go,claims.go,jws.go}` + tests + `testdata/*.json` | Merkle, file root, claim types, sign/verify, event hash |
| `…/internal/usecase/zip.go` | `ZipInfo.Files []evidence.FileEntry`, hashed inside the existing loop |
| `…/migrations/0018_evidence.{up,down}.sql` | `asset_files`, `evidence_receipts`, `evidence_anchor_batches`, `evidence_anchor_leaves` |
| `…/internal/repository/evidence_repository.go` + integration test | hand-written SQL, advisory lock per asset |
| `…/internal/usecase/evidence_usecase.go` | evidence job, sweep |
| `…/internal/usecase/evidence_anchor.go` | batches, results, proofs |
| `…/internal/usecase/verification_usecase.go` | prefer receipt-backed checks |
| `…/internal/handler/verification_handler.go`, `main.go`, `cmd/asset-worker/main.go`, `internal/config/config.go`, `internal/queue/*` | routes, wiring, flags |
| `packages/go-filescan/clamd.go` | `Version(ctx)` via `zVERSION\0` |
| `scripts/gen-receipt-key.sh` | `--evidence` |
| `apps/web/lib/{evidenceVerify.ts,bundleHash.ts}`, `app/components/shared/{EvidenceSection,FileCheck}.tsx`, `AssetVerifyView.tsx`, `VerificationReport.tsx` | in-browser checks, `/verify` |
| `scripts/verify_asset.mjs` + `scripts/verify_asset.test.mjs` | independent check, Node stdlib only |

---

### Task B1: File manifest, file root, Merkle

**Files:** Create `internal/evidence/{merkle.go,fileroot.go}` + tests, `internal/evidence/testdata/{fileroot.json,merkle.json}`. Modify `internal/usecase/zip.go`.

**Interfaces:**
```go
type FileEntry struct { Path string; Size int64; SHA256 [32]byte } // raw entry name, as in the zip
func FileRoot(files []FileEntry) [32]byte // sort by raw path bytes; leaf = SHA-256("prova-file-v1" 0x00 path 0x00 uint64be(size) sha256); Merkle below
func RootAndProofs(hashes [][]byte) ([]byte, [][]Step); func Verify(hash []byte, proof []Step, root []byte) bool; type Step struct{ Hash []byte; Left bool }
// ZipInfo gains Files []evidence.FileEntry (one per entry the canonical hash covers)
```

- [ ] **Step 1:** Record three `content_hash` golden vectors from today's `InspectZip` (plain, backslash names, empty file) into `testdata/contenthash.json` **before** editing `zip.go`.
- [ ] **Step 2: failing tests:** `TestInspectZip_ContentHashUnchanged` (the three vectors), `TestInspectZip_FilesMatchEntries`, `TestFileRoot_GoldenVector`, `TestFileRoot_BackslashName_UsesRawName`, `TestFileRoot_OrderIndependent`, `TestMerkle_MatchesJobServiceVectors` (n = 1…33, vectors generated once from job-service's `MerkleRootAndProofs` into `testdata/merkle.json`).
- [ ] **Step 3:** `bash scripts/go-test.sh asset-service ./internal/evidence ./internal/usecase -run 'FileRoot|Merkle|InspectZip'` → FAIL (undefined).
- [ ] **Step 4:** Implement; the per-file SHA-256 is computed in the existing read loop, no second pass.
- [ ] **Step 5:** same command → PASS, then the whole usecase package.
- [ ] **Step 6:** commit `feat(asset-service): file manifest and Merkle file root`.

### Task B2: Migration 0018 and repository

**Files:** Create `migrations/0018_evidence.{up,down}.sql`, `internal/repository/evidence_repository.go` + `evidence_repository_integration_test.go`.

**Schema:** spec §5 exactly, plus `evidence_receipts.dedupe TEXT NOT NULL DEFAULT ''` (on-chain id for L1, empty for L2). Append-only: triggers refuse UPDATE and DELETE on `evidence_receipts` and the anchor leaves. The down migration refuses while receipts exist. Indexes on every FK and on `asset_files.sha256`.

**Interfaces:**
```go
type Receipt struct { ID uuid.UUID; AssetID uuid.UUID; Seq int; Level, ContentHash, Dedupe, Kid, JWS string; FileRoot []byte; PrevHash, EventHash []byte; CreatedAt time.Time }
type EvidenceRepository interface {
  SaveFiles(ctx context.Context, assetID uuid.UUID, files []evidence.FileEntry) error // replace in one tx
  Append(ctx context.Context, assetID uuid.UUID, build func(prev []byte, seq int) (Receipt, error)) (Receipt, bool, error) // false = already there
  List(ctx context.Context, assetID uuid.UUID) ([]Receipt, error)
  CatalogueMatches(ctx context.Context, assetID, ownerID uuid.UUID, minSize int64, commonOwners int) (CatalogueStats, error)
  MissingEvidence(ctx context.Context, limit int) ([]uuid.UUID, error) // sealed, live, no L1 for current content_hash
}
type CatalogueStats struct { FilesChecked, MatchedFiles, MatchedBytes, CommonIgnored, AssetsCompared int64; MatchedAssets []uuid.UUID }
```

- [ ] **Step 1: failing integration tests:** `TestEvidence_Append_20Concurrent_OneChain`, `TestEvidence_Append_SameKey_ReturnsExisting`, `TestEvidence_UpdateOrDelete_Refused`, `TestCatalogueMatches_CommonAtFiveOwners_Ignored`, `TestCatalogueMatches_OwnAssets_Excluded`, `TestCatalogueMatches_SoftDeleted_Excluded`, `TestCatalogueMatches_Under64Bytes_Excluded`, `TestMissingEvidence_SkipsDraftsAndDeleted`, `TestMigration0018_DownWithRows_Refused`, `TestMigration0018_DownEmpty_OK`.
- [ ] **Step 2:** `bash scripts/go-test.sh asset-service ./internal/repository` → FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit `feat(asset-service): evidence tables and repository`.

### Task B3: Claims, signing, verification, keys

**Files:** Create `internal/evidence/{claims.go,jws.go}` + tests, `testdata/eventhash.json`. Modify `internal/config/config.go`, `scripts/gen-receipt-key.sh` (`--evidence`), `.env.production.example`, `docker-compose.yml` (asset-worker gets the private key, asset-service the public keys; both default empty).

**Interfaces:** `type Claims` = spec §6 payload; `func Sign(priv ed25519.PrivateKey, c Claims) (string, error)`; `func Verify(keys map[string]ed25519.PublicKey, raw string) (*Claims, error)`; `func EventHash(prev []byte, jws string) [32]byte`; `func ParsePrivate(b64 string) (ed25519.PrivateKey, error)`. Kid and key parsing reuse `goauth.ReceiptKeyID` and `goauth.ParseReceiptPublicKeys`. Header `{"alg":"EdDSA","typ":"prova-evidence+jwt","kid":…}`.

- [ ] **Step 1: failing tests:** `TestVerify_Valid_OK`, `TestVerify_AlgNone_Refused`, `TestVerify_HS256WithPublicKey_Refused`, `TestVerify_WrongTyp_Refused`, `TestVerify_UnknownKid_Refused`, `TestVerify_RotatedKey_StillVerifies`, `TestVerify_EachFieldTampered_Refused` (loop over payload fields), `TestEventHash_GoldenVector`, `TestConfig_EvidenceEnabledWithoutKey_FailsInProduction`, `TestConfig_APIProcessHasNoSigningKey`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./internal/evidence ./internal/config`).
- [ ] **Step 5:** commit `feat(asset-service): signed evidence receipts`.

### Task B4: Evidence job and sweep

**Files:** Create `internal/usecase/evidence_usecase.go` + test. Modify `integrity_usecase.go` (`inspectOriginal` also returns `ZipInfo.Files` and the scanner version; behaviour for disputes unchanged), `worker_usecase.go` (after a successful seal, enqueue `asset.evidence` when the flag is on), `status_usecase.go` (`registry.confirmed` enqueues a new L1 with `onchain`), `queue/*` (queue `asset-worker.evidence`, keys `asset.evidence`), `cmd/asset-worker/main.go` (consumer + sweep on the existing 10-minute ticker), `packages/go-filescan/clamd.go` (`Version`).

**Interfaces:** `TopicAssetEvidence = "asset.evidence"`; `func (u *EvidenceUsecase) Handle(ctx context.Context, payload []byte) error`; `func (u *EvidenceUsecase) Sweep(ctx context.Context) (int, error)`; `func (c *Clamd) Version(ctx context.Context) (string, error)`.

**Checks in the L2 receipt:** `archive`, `malware` (B-3), `catalogue_bundle`, `catalogue_files` (B-4), and `similarity_reference` copied from the stored detection report as Part A builds it today. L1: `integrity` = decrypt OK and recomputed hash equals `content_hash`.

- [ ] **Step 1: failing tests:** `TestEvidence_Sealed_IssuesL1AndL2`, `TestEvidence_Redelivered_NoSecondReceipt`, `TestEvidence_HashMismatch_FailedIntegrityNoStatusChange`, `TestEvidence_CiphertextModified_FailedIntegrity`, `TestEvidence_ScannerDown_RetriesNoReceipt`, `TestEvidence_KEKError_RetriesNoReceipt`, `TestEvidence_HeuristicScan_MalwarePartial`, `TestEvidence_CatalogueMatch_AttentionOnly_StatusUnchanged`, `TestEvidence_Registered_NewL1WithOnchain`, `TestEvidence_NotCoveredSimilarity_NeverPassed`, `TestEvidence_EveryCheckNamesWhatItLeftOut`, `TestSweep_BackfillsAtMost20`, `TestEvidence_FlagOff_NothingEnqueued`, `TestJobRoutingKeys_Pinned` (extend the existing pin), `TestClamdVersion_Parses`; `integrity_usecase_test.go` unchanged and green.
- [ ] **Step 2–4:** FAIL → implement → PASS: `bash scripts/go-test.sh asset-service ./...` and, for the package, `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/packages/go-filescan:/src" -w /src golang:1.26-alpine go test ./...`.
- [ ] **Step 5:** commit `feat(asset-service): evidence job with rescan, manifest and catalogue file check`.

### Task B5: Anchoring

**Files:** Create `internal/usecase/evidence_anchor.go` + test. Modify `evidence_repository.go`, `cmd/asset-worker/main.go` (ticker `EVIDENCE_ANCHOR_INTERVAL`, default 10m, retry after 30m), `main.go` (bind `anchor.confirmed` and `anchor.failed` on `asset-service.status`). Pattern: job-service `chain_usecase.go`; `anchor.requested` goes out through the existing outbox (`Enqueue`).

- [ ] **Step 1: failing tests:** `TestAnchor_BatchesUnanchoredReceipts`, `TestAnchor_NoReceipts_NoBatch`, `TestAnchor_ForeignBatch_IgnoredNoError`, `TestAnchor_RootMismatch_Ignored`, `TestAnchor_Failed_RequestedAgainAfterRetry`, `TestAnchor_DuplicateConfirm_NoChange`, `TestAnchor_ProofVerifiesAgainstRoot`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** commit `feat(asset-service): anchor evidence receipts`. Body: bind the queue before the first publish (HANDOVER rule 30).

### Task B6: Public endpoints and report

**Files:** Modify `verification_usecase.go`, `verification_handler.go`, `main.go`, `api/openapi.yaml`, `HANDOVER.md`.

**Routes** (spec §7; no gateway change: `GET /assets/*` is already OptionalAuth): `GET /assets/:id/receipts`, `GET /assets/receipt-keys` (registered before `/:id`), and the existing `GET /assets/:id/verification` gains `file_root`, `evidence_status` (`available|pending|unavailable`) and `receipts[{id, level, seq, created_at, anchor_status, tx_hash?}]`. With receipts, each check comes from the latest receipt (`legacy: false`, `receipt_id`); without them, Part A's derived lines stay.

- [ ] **Step 1: failing tests:** `TestReceipts_PublicPayload_HasNoAccountIdsOrFileHashes` (raw JSON), `TestReceipts_UnlistedStranger_404`, `TestReceiptKeys_JWKShape`, `TestRoute_ReceiptKeys_NotShadowedByID`, `TestVerification_WithReceipts_UsesThemAndLinksReceiptID`, `TestVerification_FlagOff_SameAsPartA`, `TestVerification_FailedIntegrity_ShownNotHidden`, `TestVerification_MatchedAssetIds_ModeratorOnly`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`./internal/usecase ./internal/handler`).
- [ ] **Step 5:** commit `feat(asset-service): public receipts and receipt keys`.

### Task B7: Independent verification (browser and script)

**Files:** Create `apps/web/lib/{evidenceVerify.ts,bundleHash.ts}` + tests, `app/components/shared/{EvidenceSection,FileCheck}.tsx` + tests, `scripts/verify_asset.mjs` + `scripts/verify_asset.test.mjs`. Modify `AssetVerifyView.tsx`, `VerificationReport.tsx` (link each receipt), `lib/verification.ts` (receipt evidence labels), copy in `DocsView.tsx`, `README.md`, `03-claims-audit.md`.

**Interfaces:** `verifyReceipts(list, keys, rpcUrl, anchorAddress?): Promise<ReceiptVerdict[]>` with `ok | pending | bad | unsupported`, reusing `verifyProof.ts` for the Merkle proof and the anchor transaction; `hashBundle(file: File, opts: {maxBytes: 200 << 20}): Promise<{contentHash, fileRoot, fileCount}>` using `DecompressionStream('deflate-raw')` and WebCrypto in a Worker. Script: `node scripts/verify_asset.mjs <asset-id> [--file bundle.zip] [--api URL] [--rpc URL] [--anchor 0x…]`; exit 0 verified, 1 failed, 2 could not check.

- [ ] **Step 1: failing tests:** golden vectors from B1 and B3 in TS and in the script; recompressed zip ⇒ same `content_hash`; one byte changed ⇒ mismatch; 201 MB ⇒ refused with the script command; no Ed25519 in WebCrypto ⇒ `unsupported`; zip64, encrypted and data-descriptor entries ⇒ clear error or correct result; script: tampered JWS, broken chain, wrong Merkle root ⇒ exit 1, API down ⇒ exit 2; the claims guard still passes.
- [ ] **Step 2–4:** FAIL → implement → PASS (`npx vitest run lib app/components/shared app/components/marketplace`, `node --test scripts/verify_asset.test.mjs`).
- [ ] **Step 5:** commit `feat(web): verify evidence and downloaded bundles independently`.

### Task B8: Local end-to-end and close

- [ ] Rebuild asset-service on the p3e2e stack with Anvil + blockchain-service (anchor key = Anvil test key), `EVIDENCE_ENABLED=true`, a generated local evidence key.
- [ ] Upload two bundles (Windows-zipped tsx/png, Python) → L1 + L2 receipts → anchor tx on Anvil → `/verify` in the browser and `verify_asset.mjs` both say verified; the downloaded zip passes FileCheck.
- [ ] Tamper runs: edit one receipt row in a copy of the DB dump, flip one ciphertext byte in MinIO, change one file in the zip ⇒ each reported as failed.
- [ ] Measure a 500 MB bundle: evidence job time and peak memory of asset-worker.
- [ ] Regression: asset-service `./...`, web full suite, mobile, ai-service similarity, gateway, mcp-server, E2E p3/p5/p6 (+ p7 now that Anvil runs).
- [ ] Recovery drill: flag off, previous image, marketplace E2E green.
- [ ] ADR-064 written as Proposed; HANDOVER rows for the new queue, topic and key; `graphify update .`; commit.

**STOP B.** Report the run above, tamper results, the 500 MB numbers, test totals, deploy order and the staging secrets needed. Wait for approval before any Fuji transaction, staging deploy or Part C.

## Deploy notes (for later, not part of this plan's approval)

1. Migration 0018 first (additive), then asset-service + asset-worker with the flag **off**.
2. Add `EVIDENCE_SIGNING_KEY` (asset-worker) and `EVIDENCE_PUBLIC_KEYS` (asset-service) as staging secrets.
3. Turn the flag on; the sweep backfills 20 assets per tick.

## Rollback

`EVIDENCE_ENABLED=false` returns Part A behaviour. The previous image runs on the new schema (additive). Receipts stay; the down migration refuses while they exist, by design.
