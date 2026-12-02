# PE-1 specification: honest verification, signed evidence, static preview

- **Status:** Proposed 01/12/2026. Parts A and B approved (D-14, D-16). Part C architecture approved with the changes of D-17 (02/12/2026), written into §5–§8, §10, §11.
- **Decisions:** `docs/planning/verified-marketplace/01-decision-log.md` (D-1…D-10, M-1…M-6). **Audit:** `00-audit.md`. **Direction:** `02-preview-engine-design.md`.
- **Plan:** `docs/superpowers/plans/2026-12-01-verified-pe1.md`.
- **ADR:** 064 is written when this spec is accepted.

## 1. Goal and scope

A buyer can see what Prova really checked on an asset, verify it without trusting Prova's page, and look at a watermarked preview derived from the exact bundle on sale.

| In PE-1 | Not in PE-1 |
|---|---|
| Remove every false verification claim | Interactive previews and a preview domain (PE-2) |
| Per-check report with coverage and limits | Running or building seller code (PE-3, PE-4) |
| Signed, hash-chained, anchored receipts for L1 integrity, L2 checks, P1 render | Build, execution, TEE, ZK receipts |
| Buyer-side file check in the browser and by script | Writing `fingerprintRoot` on chain, any contract change |
| Static previews: images, n8n workflow graph, PDF pages | Office documents, video, audio, Figma/PSD, automatic screenshots |
| Byte-identical file check against Prova's catalogue | Near-duplicate index over the catalogue (VS-1) |

Parts are independent and separately approvable: **A** honest reporting, **B** evidence, **C** preview (images, workflow), **D** PDF. D can be dropped without touching A–C.

### Success criteria

1. No page claims a check that did not run. "4/4 passed" is gone.
2. Every listed asset has a report; each line says checked, not checked, does not prove.
3. A third party verifies a receipt with `scripts/verify_asset.mjs` and a public RPC, and any tampering fails.
4. A buyer drops the downloaded zip on `/verify` and learns whether it is the registered bundle.
5. A seller gets a watermarked preview for image, workflow and PDF bundles, tests it privately, then publishes it.
6. Existing suites stay green: asset E2E, contracts, MCP guard and E2E, x402, web, mobile.

## 2. What is wrong today (evidence)

| # | Fact | Source |
|---|---|---|
| F1 | Product page shows "Verification report, 4/4 passed" for every asset; it reads no data | `AssetDetailsView.tsx` verification section, `ui.tsx` `trustChecks` |
| F2 | All 4 listed staging assets: `files_scanned = 0`, verdict `PASS`, level `safe` | staging, read-only, 01/12 |
| F3 | The similarity index has 15,429 research files and no Prova asset | `index_build.py`, staging `/similarity/status` |
| F4 | Copy says IPFS CID and a fingerprint Merkle root are on chain; both are always empty | `registrar.go`, `StatTicker.tsx`, `DocsView.tsx` |
| F5 | Mobile prints "kiểm tra trùng: safe" | `project_detail_screen.dart` |
| F6 | A partial scan (time budget) is reported like a full one | `engine.py` `partial`, never surfaced |

## 3. Evidence vocabulary

**Status** of a check: `passed`, `attention` (finding to read), `failed`, `not_covered` (ran, compared nothing), `not_run`.
**Coverage:** `full`, `partial`, `none`.

Rules:
- Green only when `status = passed` **and** `coverage = full`.
- A check's coverage is capped at `partial` while its reference leaves out Prova's own catalogue. So `similarity_reference` can be `passed` (no match found) but is never green in PE-1.
- No aggregate score, no "n of n", no single badge, in any language.
- A check with no stored data is `not_run`, never hidden.

### Checks in PE-1

| id | Level | Checked | Does not prove |
|---|---|---|---|
| `integrity` | L1 | sealed bundle decrypts, opens, and its canonical hash equals `content_hash` | originality, safety, that the seller is the author |
| `archive` | L2 | zip structure and limits, all entries | that the content is useful or complete |
| `malware` | L2 | ClamAV engine and signature version on the whole bundle | absence of unknown malware, backdoors or harmful logic |
| `catalogue_bundle` | L2 | no other Prova asset has the same bundle hash | that modified copies do not exist |
| `catalogue_files` | L2 | byte-identical files in other sellers' assets | edited copies; who was first; anything outside Prova |
| `similarity_reference` | L2 | supported-language files against the named research corpus | originality; comparison with other sellers, GitHub or the web |

Always listed as **not checked** in PE-1: `build`, `runtime_behaviour`, `dependency_vulnerabilities`, `dependency_licences`, `secrets`, `image_originality`, `document_originality`, `authorship`.

`catalogue_files`: files of 64 bytes or more; a SHA-256 present in assets of 5 or more owners counts as common and is ignored and counted. Any remaining match gives `attention` with counts only. It **never** changes the asset status, the verdict or the listing (no business rule change). Ids of matched assets are visible to moderators only.

## 4. Architecture

```mermaid
flowchart LR
  subgraph existing
    UP[upload] --> AW1[asset-worker<br/>process, ClamAV, detect, seal]
    AI[ai-service similarity] --> AW1
  end
  AW1 -->|asset.evidence| AW2[asset-worker evidence job<br/>decrypt, re-hash, rescan, manifest, sign]
  AW1 -. seller asks .-> AW3[asset-worker preview job]
  AW3 -->|PDF bytes, internal network| PR[pdf-renderer<br/>no secrets, no egress]
  AW2 --> PG[(Postgres<br/>receipts chain)]
  AW3 --> MD[(MinIO asset-media)]
  AW3 -->|image.moderate kind=preview| MOD[ai-service NSFW]
  PG -->|anchor.requested| BC[blockchain-service] --> FJ[Avalanche Fuji]
  AS[asset-service API] --> PG
  AS --> MD
  W[web: report, preview tab, /verify] --> AS
  V[scripts/verify_asset.mjs] --> AS
  V --> FJ
```

- No new business service. Evidence and preview jobs run in **asset-worker** on a new queue `asset-worker.preview` (prefetch 1 already), so uploads are never delayed.
- `pdf-renderer` is a third binary in the asset-service image and a tool container like ClamAV, not a business service.
- asset-service (API) holds **no** signing key; asset-worker holds it.
- blockchain-service, contracts, MCP, x402, escrow, dispute: no change. gateway: one route.
- Flags, all default `false`: `EVIDENCE_ENABLED`, `PREVIEW_ENABLED`, `PREVIEW_PDF_ENABLED`. Part A has no flag: removing a false claim must not be switchable.

## 5. Data model

Migration `0018_evidence` (asset-service, `public` schema, additive):

| Table | Columns (key points) |
|---|---|
| `asset_files` | `asset_id` FK, `path` ≤ 1024, `size_bytes` ≥ 0, `sha256` BYTEA(32); PK (`asset_id`,`path`); index on `sha256` |
| `evidence_receipts` | `id` UUID, `asset_id` FK, `seq` ≥ 1, `level` in (`L1_INTEGRITY`,`L2_CHECKS`,`P1_RENDER`), `content_hash` CHAR(64), `file_root` BYTEA(32) null, `dedupe` TEXT default '' (on-chain id or preview id), `kid`, `jws` TEXT, `prev_hash` BYTEA(32) null, `event_hash` BYTEA(32), `created_at`; UNIQUE(`asset_id`,`seq`) and UNIQUE(`asset_id`,`level`,`content_hash`,`dedupe`); CHECK `(seq = 1) = (prev_hash IS NULL)`; append-only triggers |
| `evidence_anchor_batches`, `evidence_anchor_leaves` | same shape as `job.anchor_batches` / `job.anchor_leaves` |

Migration `0019_asset_previews` (changed by D-17):

| Table | Columns (key points) |
|---|---|
| `asset_previews` | `id`, `asset_id` FK, `content_hash` (input bundle), `bundle_version`, `strategy` in (`images`,`workflow`), `status`, `attempt` (fencing counter), `error_code`, `error_detail` ≤ 2000, `selection` TEXT[] (≤ 12 confirmed entry names), `labels` in (`names`,`generic`), `graph` TEXT null (owner review, exact bytes), `public_graph` TEXT null (published bytes), `output_hash` CHAR(64) null, `preview_hash` CHAR(64) null (what was published), `published` bool, `published_at`, `requested_by`, timestamps, `disabled_by`, `disabled_at`, `disabled_reason` 5–500; partial UNIQUE(`asset_id`,`strategy`) where status not in (`FAILED`,`DISABLED`) |
| `preview_candidates` | `preview_id` FK, `k`, `source_path`, `w`, `h`; owner-only candidate thumbnails; deleted when the selection is confirmed or after 24 h |
| `preview_pages` | `id`, `preview_id` FK, `attempt`, `n`, `source_path`, `source_sha256`, `w`, `h`, `status` (`pending`,`approved`,`rejected`), `requested_at`, `thumb_sha256`, `lg_sha256`; UNIQUE(`preview_id`,`attempt`,`n`) |
| `preview_views` | `id`, `preview_id` FK, `account_id` null, `guest_session` UUID null (random per key, links nothing else), `viewed_at`; **no IP, no device data**; rows older than 90 days deleted by the sweep |

No admin view: moderators act from the existing admin asset panel (D-17 C-5).

File hashes are **not** published: a small file with a guessable secret could be brute-forced from its hash. Only the root and counts are public; whoever holds the bundle recomputes the root.

`file_root`: entries sorted by path bytes; `h = SHA-256("prova-file-v1" ‖ 0x00 ‖ path ‖ 0x00 ‖ uint64be(size) ‖ sha256(content))`; Merkle over `h` with the existing rule (leaf `0x00`, node `0x01`, odd node promoted).

## 6. Receipts

Compact EdDSA JWS. Header `{"alg":"EdDSA","typ":"prova-evidence+jwt","kid":…}`. `kid` = first 16 hex of SHA-256(public key) (same rule as ADR-060). Payload:

```json
{
  "v": 1, "jti": "<uuid>", "iss": "prova/asset-worker", "iat": 1796000000,
  "level": "L2_CHECKS",
  "subject": {"asset_id": "…", "version": 1, "content_hash": "<64 hex>", "file_root": "<64 hex>",
              "file_count": 11, "size_bytes": 21448000,
              "onchain": {"chain_id": 43113, "contract": "0x…", "asset_id": "0x…"}},
  "checks": [{"id": "similarity_reference", "status": "not_covered", "coverage": "none",
              "checked": {"files": 0, "of_files": 11}, "skipped": {"not_source_ext": 11},
              "reference": {"name": "research-corpus", "documents": 15429, "contains_prova_assets": false},
              "tool": {"name": "prova-similarity", "version": "…"},
              "performed_at": "2026-12-01T00:00:00Z", "does_not_prove": ["originality", "other_sellers", "web"]}],
  "not_checked": ["build", "runtime_behaviour", "…"],
  "runner": {"name": "asset-worker", "build": "<git sha>"},
  "prev": "<64 hex or empty>"
}
```

- `event_hash = SHA-256(prev_hash ‖ SHA-256(jws ASCII bytes))`; `prev` in the payload equals the previous `event_hash`. Stored JWS bytes are the only truth; nothing is re-serialised.
- `onchain` is null until the asset is REGISTERED. Registration after the receipt produces a new L1 receipt.
- `P1_RENDER` is issued when the seller publishes a preview (dedupe = `preview_id:preview_hash`). `subject` carries asset id, bundle version and input `content_hash`; it adds `render: {preview_id, strategy, preview_hash, sources:[{path, size, sha256}], outputs:[{n, thumb_sha256, lg_sha256}] (images) or graph_sha256 (workflow), labels, renderer:{name, build}, watermark:{policy:"prova-wm-v1", text, opacity:0.18, pattern:"diagonal-tiled", variants:["thumb","lg"]}, rendered_at}`. `preview_hash` = SHA-256 of `"prova-preview-v1" 0x00` followed, for images, by `uint32be(n) ‖ thumb_sha256 ‖ lg_sha256` of each published page in `n` order, and for a workflow by the exact published graph bytes. It claims only "these published bytes came from these files of this bundle version with this renderer and watermark policy". Selected source hashes are public because the seller chose to show those files; the §5 rule against publishing per-file hashes still holds for every other file.
- Key: `EVIDENCE_SIGNING_KEY` (asset-worker only), `EVIDENCE_PUBLIC_KEYS` (asset-service, `{kid: base64}`); created by `scripts/gen-receipt-key.sh --evidence --print`. In production with `EVIDENCE_ENABLED=true` a missing or malformed key stops the process. Rotated-out kids stay published.
- Anchoring: every `EVIDENCE_ANCHOR_INTERVAL` (default 10m) unanchored receipts become one Merkle batch and one `anchor.requested`. Same contract-free flow as escrow, dispute and job. Nothing waits on it.

**What the signature means:** Prova's worker recorded this. It does not prove the code is safe or correct, and the page says so. Because the kid is inside the anchored bytes, Prova cannot later re-sign history with another key unnoticed.

### Triggers

| Event | Receipt |
|---|---|
| bundle sealed after detection | L1 + L2 |
| `registry.confirmed` | L1 (with `onchain`) |
| sweep: sealed asset without L1 for its hash, 20 per tick | L1 + L2 (backfills existing assets) |
| preview READY | P1_RENDER |

Idempotent per (`asset_id`, `level`, `content_hash`, on-chain id or preview id). An infrastructure error is retried and never becomes a finding (same rule as `CheckIntegrity`). A hash mismatch gives `integrity: failed`, a SECURITY log line and a metric; the asset status does not change.

## 7. API contracts

All JSON uses the platform envelope. Listing rules apply: not listed ⇒ 404 except owner, entitled buyer, moderator.

| Route | Auth | Result |
|---|---|---|
| `GET /api/v1/assets/:id/verification` | optional | `{asset_id, content_hash, file_root, file_count, evidence_status: available\|pending\|unavailable, checks[], not_checked[], receipts[{id, level, seq, created_at, anchor_status, tx_hash?}]}` |
| `GET /api/v1/assets/:id/receipts` | optional | `{scheme, receipts[{id, level, seq, jws, prev_hash, event_hash, created_at, anchor{status, merkle_root, leaf_index, leaf_count, proof[], chain_id, tx_hash, anchored_by}\|null}]}` |
| `GET /api/v1/assets/receipt-keys` | none | `{keys:[{kid, kty:"OKP", crv:"Ed25519", x}]}`; rotated-out keys stay listed |
| `GET /api/v1/assets/:id/previews` | optional | `{previews[{id, strategy, pages[{n,w,h}], graph?, labels, preview_hash, watermark:true, published_at}], disclaimer_code}`: published, READY, not superseded. The owner also sees status, error, attempt, candidates, unpublished previews and the review graph |
| `POST /api/v1/assets/:id/previews` | owner | body `{strategy, source_path?}` → 202 `{preview}` (images start at `SCANNING`; workflow needs `source_path`); 409 `PREVIEW_EXISTS`, 422 `NOT_PREVIEWABLE` |
| `POST /api/v1/assets/:id/previews/:pid/selection` | owner | body `{source_paths[1..12]}` from the candidates, only in `SELECTING` → 202; 422 `SELECTION_INVALID` |
| `POST /api/v1/assets/:id/previews/:pid/publish` | owner | body `{output_hash, labels?}`: the hash the seller reviewed must equal the stored one (else 409 `PREVIEW_CHANGED`); only `READY` |
| `POST …/:pid/unpublish` · `DELETE …/:pid` | owner | 200; revokes every key |
| `GET /api/v1/assets/:id/preview-options` | owner | `{options[{strategy, count, source_paths[≤48], reason?}]}` from the stored file tree (no decrypt) |
| `POST /api/v1/assets/:id/preview-sessions` | optional | body `{preview_id}` → 201 `{token, expires_at}`, TTL 15 min |
| `GET /api/v1/assets/:id/previews/:pid/pages/:n/:size` (`thumb`\|`lg`) and `…/candidates/:k` (owner) | key | JPEG; `?s=<token>` for both sizes |
| `POST /api/v1/moderation/previews/:pid/disable` | moderator | body `{reason}` 5–500 chars; records admin id and time |

Key (D-17 C-1): 32 random bytes, base64url, stored in Redis for 15 minutes as `{asset_id, preview_id, content_hash, attempt, resource: "pages"}` and added to a per-preview set. Every page request checks the key **and** the live preview row (published, READY, same `content_hash` and `attempt`, asset viewable). Disable, unpublish, delete and supersede delete the whole set, so earlier keys stop at once. Wrong, expired or revoked ⇒ 403 `PREVIEW_TOKEN`.

Rate limits: verification/receipts 120/min, keys 60/min, sessions 30/min per account or IP, pages 600/min, create preview 20/day per seller. The IP used for rate limiting stays in process memory and is never stored (D-17 C-2).

Compatibility: `PublicAsset.detection_level` stops being sent (it was optional; web never read it; mobile hides the line when empty, so installed builds are fixed too). `asset.uploaded`, `registry.*` unchanged. `detection.completed` gains `summary.coverage`; old events still parse. `level` is `""` when nothing was compared. Verdicts and the state machine are unchanged.

Gateway: one explicit route, `POST /assets/:id/preview-sessions` with OptionalAuth (the wildcard requires sign-in). Two-line change plus the guard test. MCP allowlist unchanged.

`summary.coverage` from ai-service:

```json
{"status": "none|partial|full", "files_total": 11, "files_compared": 0, "skipped": {"not_source_ext": 11},
 "languages": {}, "reference": {"name": "research-corpus", "documents": 15429, "contains_prova_assets": false}}
```

Here `full` means every file entry of the bundle was compared with the reference (asset-service then applies the cap of §3); skipped directories, unsupported extensions or a spent budget make it `partial`.

## 8. Preview engine (Part C)

**State (D-17):** images `SCANNING → SELECTING → QUEUED → RENDERING → MODERATING → READY`; workflow `QUEUED → RENDERING → READY`; any of them `→ FAILED` or `→ DISABLED`. `published` is a separate flag set only by the seller's explicit confirmation of a READY preview. The asset state machine does not change; listing never needs a preview.

**Seller confirmations (C-3, C-6):** nothing is pre-selected. `SCANNING` renders owner-only candidate thumbnails (≤ 48, watermarked, never moderated or shown to anyone else). The seller ticks 1–12 and confirms; only then the render starts. After moderation the seller reviews the rendered pages or the whole workflow diagram, chooses `names` or `generic` labels (generic = "Step 1…n"; names are then never served), and publishes by sending back the `output_hash` they reviewed.

**Job:** claim the preview by incrementing `attempt` (CAS from the expected status) → decrypt the sealed original to a temp file → re-check `content_hash` → normalise names (backslash to slash; reject absolute, drive letter, `..`, NUL; case-insensitive collision keeps the first and reports it) → select → render → store under `previews/<preview_id>/<attempt>/…` → moderate. Every write is conditioned on the same `attempt` and on the preview not being `FAILED`/`DISABLED`, so a stale or re-queued worker cannot overwrite a newer attempt or revive a superseded preview. Temp files are removed on every path. Re-delivery is safe.

**New version (C-4):** a new version is a new asset row with `parent_asset_id`. When it is sealed, every preview of the parent asset (same owner) becomes `FAILED: SUPERSEDED`, unpublished, and all its keys are revoked in the same step. Nothing re-renders automatically; the seller may create previews for the new version.

| Strategy | Detect | Output | Limits |
|---|---|---|---|
| `images` | PNG/JPEG/WebP by magic bytes (never the extension or a header) | `thumb` 480 px, `lg` 1600 px JPEG, watermark burned in | ≤ 48 candidates, 12 selected, 5 MB and 4096 px each; the zip member is read through a 5 MB + 1 limit whatever its header says, and the image header is checked before any pixel is decoded (existing `go-imaging`); skipped files are counted with the reason |
| `workflow` | valid UTF-8 JSON ≤ 2 MB (member read through a 2 MB + 1 limit) with `nodes[]` and `connections{}` (n8n) | projection: node id, name (≤ 60 chars, control and bidi characters stripped), type (`^[A-Za-z0-9@/._-]{1,80}$`), position, edges | 300 nodes, 1,000 edges. `parameters`, `credentials`, `pinData`, `staticData`, `webhookId`, `notes`, `meta` are dropped by building a new object, never by deleting keys |
| `pdf` | `%PDF-` magic | pages as JPEG, same sizes, watermark burned in | Part D (adds `pdf` to `strategy`) |

Raw HTML/CSS/JS (D-2): PE-1 offers **seller-provided** screenshots (the existing moderated gallery, ADR-035) and bundled images. Automatic screenshots or video mean running seller code in a browser, so they wait for PE-3; interactive opt-in is PE-2. The seller page says this.

**Watermark:** diagonal tiled text `PROVA PREVIEW · <first 8 of asset id>`, 18 % opacity, drawn into the pixels before JPEG encoding, all variants. Font from `golang.org/x/image` (already a dependency).

**Moderation:** every page image goes through the existing NSFW queue with a new kind `preview` (`image.moderate` → `image.moderated.preview`). Only approved pages are served, fail-closed: model down ⇒ stays `MODERATING`. No approved page ⇒ `FAILED: MODERATION_REJECTED`. Pending pages are asked again after `MODERATION_RETRY_AFTER`.

**Serving on `provaspace.app`:** only bytes Prova encoded itself (JPEG) and JSON rendered as text. No seller byte is served as is. Headers: `image/jpeg`, `nosniff`, `Content-Security-Policy: default-src 'none'`, and `private, no-store` on every size, so a revocation is not outlived by a cache.

**Error codes** (VN and EN text in the web app): `NOT_PREVIEWABLE`, `SELECTION_INVALID`, `SELECTION_EXPIRED`, `SUPERSEDED`, `PREVIEW_CHANGED`, `HASH_MISMATCH`, `NO_USABLE_IMAGE`, `IMAGE_TOO_LARGE`, `WORKFLOW_INVALID`, `WORKFLOW_TOO_LARGE`, `PDF_ENCRYPTED`, `PDF_CORRUPT`, `PDF_LIMIT`, `RENDERER_OFF`, `MODERATION_REJECTED`, `INTERNAL`.

**Cleanup:** the sweep deletes objects and pages of `FAILED`, `DISABLED` or deleted previews, of older attempts and of soft-deleted assets; deletes candidate thumbnails once the selection is confirmed and fails `SELECTING` previews older than 24 h (`SELECTION_EXPIRED`); re-queues `SCANNING`/`QUEUED`/`RENDERING` older than 15 min (max 3 attempts, then `FAILED: INTERNAL`); asks again for pages pending longer than `MODERATION_RETRY_AFTER`; deletes `preview_views` older than 90 days.

## 9. PDF rendering validation (D-5, Part D)

Throwaway probe, 01/12/2026, outside the product code (source kept in `docs/planning/verified-marketplace/pdf-probe/` so the numbers can be reproduced): go-pdfium v1.21.5, wazero v1.12.0, Go 1.26, WSL x86-64, one core. Nothing was installed in Prova.

### 9.1 ARM64

- Cross-compiles with CGO off to `linux/arm64` (12 MB binary).
- Run under QEMU user emulation: renders, rejects corrupt input, and page 0 is **byte-identical** to the amd64 output.
- **Not done:** native timing on the Oracle VPS. The deploy runbook requires the owner's go-ahead for anything run there. See G0.

### 9.2 Licences and maintenance

| Component | Licence | Maintenance |
|---|---|---|
| go-pdfium v1.21.5 | MIT | released 17/11/2026; several releases since 09/2026 |
| PDFium (prebuilt `pdfium.wasm`, 6 MB, embedded; build 8165 according to the project's CI) | Apache-2.0 per the project; bundles FreeType, libjpeg-turbo, OpenJPEG, lcms2, zlib, so a NOTICE file is needed | updated with minor versions |
| wazero v1.12.0 | Apache-2.0 | 28/05/2026 |
| go-commons-pool, google/uuid, x/text, x/sys | Apache-2.0, BSD | compiled in, small |

- The module graph lists gRPC, go-plugin and two beta runtimes (`wago`, `wazy`); **none is compiled in** (checked with `go list -deps`).
- go-pdfium ≥ 1.20 needs `go 1.26.0`: asset-service's directive moves from 1.25.0 (ADR-003 allows this when a dependency needs it; user-service is already there).
- OSV: no advisory for wazero, go-pdfium or go-commons-pool on 01/12/2026. PDFium itself had several memory-safety CVEs in 2026, so updates are a monthly duty and the isolation below is required.
- Supply chain: the WASM is a prebuilt binary we cannot reproduce; pinned by `go.sum`.

### 9.3 Memory and CPU (x86-64, one core)

| Case | Init | Render | Peak RSS |
|---|---|---|---|
| Default settings, 5 pages of a real 13-page deck | 3.5–6.5 s | 1.5 s | **488 MB** (about 330 MB after init alone) |
| Compilation cache warm, GC tuned (`GOMEMLIMIT=150MiB`, `GOGC=50`, memory returned) | 0.08 s | 1.4 s | **186 MB** (48 MB after init) |
| Interpreter instead of compiler | 0.3 s | 15.3 s | 406 MB |
| Hostile files, tuned | 0.08 s | trapped in 0.8–3.0 s | **576 MB** |

So the 256 MiB in the design draft was wrong. Budget: container 768 MiB, 0.5 CPU, one render at a time, child process that exits after each document.

### 9.4 Parsing security

| Input | Result |
|---|---|
| corrupt, truncated, not a PDF | clean error at once |
| password-protected | clean error → `PDF_ENCRYPTED` |
| 2,000,000 × 2,000,000 pt page | rendered into the fixed pixel box |
| 20,000 pages | first 5 in 0.2 s |
| recursive forms, nested-form bomb, 560 MB Flate bomb, 3 M operators | trapped inside WASM at the memory cap, 0.8–3.2 s |
| 20000 × 20000 image | 13.6 s and OK; with a 3 s budget the deadline stopped it at 2.9 s |
| JavaScript open action | ignored; a static render never runs it |

**Finding:** by default go-pdfium mounts the host's `/` into the WASM guest, and the probe opened a host file that way. With an explicit empty `FSConfig` the same call fails. The spec requires the empty config and a test that pins it.

### 9.5 Isolation

Two independent layers, because a WASM runtime can have compiler bugs (Wasmtime, a different runtime, had an ARM64 escape in 2026):

1. WASM guest: empty filesystem, 192 MiB memory cap, deadline with module close, no network imports.
2. `pdf-renderer` container: no secrets, no database, no broker, read-only root, `cap_drop: ALL`, `no-new-privileges`, `pids_limit 64`, non-root distroless, 768 MiB / 0.5 CPU, on an `internal: true` network shared **only** with asset-worker. No egress and no route to Postgres, Redis, MinIO or RabbitMQ.

asset-worker calls it over HTTP on that network, as it already calls ClamAV over TCP. It treats the answer as untrusted: page count and size caps, JPEG re-decoded and re-encoded by `go-imaging`, then watermarked.

Compilation cache: tmpfs written once by the parent at start; the parent verifies its SHA-256 before each child.

Interface: `POST /render?pages=1..5&width=1240`, body ≤ 10 MB `application/pdf` → `200 {"pages":[{"n":1,"w":…,"h":…,"jpeg":"<base64>"}],"page_count":13,"metrics":{"cpu_ms":…,"peak_rss_kb":…,"wall_ms":…}}`; `422 {"code":"PDF_ENCRYPTED|PDF_CORRUPT|PDF_LIMIT"}`; `503` busy. `GET /health`.

Pages: `min(5, max(1, floor(20 % of page_count)))`, 20 s per document.

### 9.6 Failure handling and the G0 gate

| Failure | Behaviour |
|---|---|
| child trap, deadline, OOM kill | 422 `PDF_LIMIT`, child gone, parent stays up |
| container killed | Docker restarts it; the job retries once, then `FAILED: PDF_LIMIT` |
| renderer unreachable | retried with backoff, then `FAILED: RENDERER_OFF`; images and workflow unaffected |
| answer malformed or oversized | `FAILED: PDF_CORRUPT`, logged |

**G0 (needs your OK, blocks Part D only):** run the same probe once on the VPS, at a quiet time, under `systemd-run` with 768 MB and half a CPU, no network, about two minutes, files removed after. Pass when: warm init ≤ 0.5 s, 5-page deck ≤ 8 s, cold init ≤ 30 s, peak ≤ 700 MB, gateway P99 unaffected. Fail ⇒ Part D is dropped and I report alternatives.

**G0 result (02/12/2026, 15:04 and 15:07 UTC, Oracle A1 arm64, 2 vCPU, load 0.1, 7.7 GB available).** Probe `fddd8c36…` (sha256 of the arm64 binary) built with Go 1.26.11, go-pdfium v1.21.5, wazero v1.12.0; real deck = `docs/presentations/unihack-2026/prova-unihack.pdf` (13 pages, 1.8 MB). Transient unit `systemd-run -p MemoryMax=768M -p MemorySwapMax=0 -p CPUQuota=50% -p PrivateNetwork=yes`; the second run read its own cgroup: `memory.max=805306368`, `cpu.max=50000 100000`, interfaces `lo` only. The first run's in-unit gateway sampler was broken (script error), so a second, shorter run (41 s: cold, 2 warm, flate bomb) measured the gateway during load and the cgroup peak. `/tmp/g0` removed after each run; no unit left; no container, config or app changed.

| Criterion | Limit | Measured | |
|---|---|---|---|
| warm init | ≤ 0.5 s | 0.31–0.47 s (6 runs) | pass |
| 5 pages of the deck | ≤ 8 s | 4.03–4.22 s | pass |
| cold init (empty compilation cache) | ≤ 30 s | 24.0 s, 24.4 s | pass |
| peak memory | ≤ 700 MB | cgroup `memory.peak` 605 MB (flate bomb); per process ≤ 577 MB; tuned deck 187 MB; `oom_kill 0` | pass |
| gateway `/health` P99 (300 / 3,000 requests, loopback) | "unaffected" | before 1.0 / 1.5 ms, during 3.4 ms (p95 1.9 ms, max 37.6 ms), after 1.1 / 1.1 ms | owner's call: 2.3× in relative terms, 3.4 ms absolute (ADR-057 target < 50 ms) |

Other: default settings (no cache, no tuning) 478 MB and 9.1 s init; all 13 pages 6.8 s; `many_pages` 5 of 20,000 in 0.7 s; encrypted, corrupt, truncated, not-a-PDF refused at open in ≤ 23 ms; billion laughs, flate bomb, many ops and recursive forms trapped inside WASM in 2.6–8.5 s at ≤ 577 MB; the 20000 × 20000 image hit the 20 s deadline (19.7 s, 257 MB); `/etc/hostname` not readable with the empty `FSConfig`. CPU: 58 s of CPU over 116 s for the whole set (the 50 % quota held).

### 9.7 Part D decisions (D-18, 02/12/2026)

- Pages: the renderer renders the first `min(N, max(1, floor(page_count / 5)))` pages with `N = 5`; there is no page picker. The seller reviews every rendered page before publishing, as for images.
- A PDF preview names one `.pdf` member of the sealed zip (≤ 10 MiB, `%PDF-` magic checked by the worker before the renderer sees it) and goes straight to `QUEUED`; then `RENDERING → MODERATING → READY` like images.
- Migration `0020`: `strategy` also allows `pdf`; `renderer_build` (text) records the renderer build that produced the pages, and `P1_RENDER.renderer` for a PDF is `{name: "pdf-renderer/pdfium-wasm", build: renderer_build}`. Down is refused while a `pdf` row exists.
- Buyers see a published PDF preview in its own tab "Tài liệu / Document", next to "Pages" and "Workflow".
- Renderer metrics (`cpu_ms`, `peak_rss_kb`, `wall_ms`, pages) go to the asset-worker log only.
- `PREVIEW_PDF_ENABLED=false` (default): no `pdf` option, create refused (`NOT_PREVIEWABLE`), a queued PDF preview fails `RENDERER_OFF`, and published PDF previews are hidden at once (list, session and page; old keys 403). Images and workflow do not change.

## 10. UI flows

**Buyer, asset page** (`AssetDetailsView`): "Verification report" becomes a list of checks from `/verification`. Each row: name, status chip with text (never colour alone), one-line coverage ("0 of 11 files compared"), expandable *Checked / Not checked / Does not prove*. A "Not checked" block follows. Below: content hash, receipts with anchor status, link to `/verify?asset=`. Loading skeleton, error with retry, and "Evidence is being prepared" when pending.

**Buyer, preview:** `PreviewPanel` gains tabs *Pages* and *Workflow*. Pages open in a viewer (keyboard, zoom, page count); the token is fetched on open and renewed at 80 % of its life. Permanent note under the viewer: VN "Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình." EN "This preview is watermarked. Watermarks and download limits cannot stop screenshots or screen recording."

**Public `/verify?asset=`:** three blocks: on-chain ownership (existing), receipts (signature, chain, Merkle path, anchor transaction, checked in the browser), and **Check my file** (drop the zip; hashing stays in the browser; result matches / does not match / cannot check, with the limit of 200 MB uncompressed and the script for larger files).

**Seller, My assets → Preview tab:** detected options, create, candidate thumbnails with nothing ticked, select up to 12 and confirm, live status, readable error, private review of every rendered page or the whole diagram (with the names/generic label choice), publish only by an explicit confirmation, unpublish, page list with moderation state, receipts. Upload step 3 shows the real checks as they complete.

**Admin:** "Disable preview" in the existing admin asset panel with a required reason (5–500 chars); admin id, time and reason recorded; keys revoked at once.

**Mobile:** remove the "kiểm tra trùng" fragment. No preview UI in PE-1.

### Claims to replace

| Where | Today | New (EN; VN in the plan) |
|---|---|---|
| `AssetDetailsView` header chip | 4/4 passed | removed |
| `ui.tsx` `trustChecks` duplicate card | AI originality check, compared against the catalogue | Duplicate check: blocks a bundle identical to another Prova asset. Code comparison covers supported languages only; each report states its scope. |
| `ui.tsx` `trustChecks` malware card | scans the whole bundle | ClamAV scans the bundle at upload and detected bundles are rejected. This does not prove the code is safe. |
| `ui.tsx` pipeline step | AI check | Duplicate check |
| `ui.tsx` register stage | Platform signs the verification result | Platform signs that the bundle passed the upload pipeline |
| `AssetMarketplaceView` title, subtitle | Verified source code… AI-checked for originality | Source code with checkable evidence… malware-scanned, checked for identical bundles, ownership recorded on-chain |
| landing `TrustSection` | AI compares with the existing catalogue | Identical bundles are refused; each asset lists what was and was not checked |
| landing `StatTicker` | SHA-256 + IPFS; AI Similarity | SHA-256 + Avalanche; Identical-bundle check |
| `DocsView` | fingerprint, IPFS CID and winnowing root on chain | content hash and owner; the fingerprint and CID fields exist in the contract and are empty today |
| `McpPage` x402 | similarity check | adds: against a research corpus; not a search of Prova's catalogue |

## 11. Security model

| Threat | Control |
|---|---|
| Forged or edited receipt | Ed25519 key only in asset-worker; hash chain; append-only triggers; anchored Merkle root |
| Prova rewrites history | anchored `event_hash`; a rewritten chain fails the anchor check |
| Key theft | asset-worker only, env secret, rotation (old kids stay published); stated limit: theft allows new false receipts until rotation |
| Signature oracle | the worker signs only facts it derived; no API accepts claims to sign |
| Malicious PDF | §9.5 |
| Image bomb, polyglot | existing `go-imaging` caps, re-encode |
| Workflow JSON leaking secrets | allowlist projection, length and charset limits, rendered as text |
| NSFW or illegal preview | moderation fail-closed, report button, moderator disable, freeze hides previews (listing rule) |
| Preview scraping | every page by a 15-minute key, rate limits on keys and pages, `no-store`, watermark; stated as a deterrent |
| Stale or re-queued render job | `attempt` fencing on every write and object key; superseded and disabled previews cannot be revived |
| Revocation outlived by keys or caches | per-preview key set deleted on disable/unpublish/delete/supersede; every request re-checks the row; `no-store` |
| Hash brute force | file hashes never published |
| Zip name tricks | normalisation before any use as a path or key; object keys never contain seller names |
| Decompression in the browser check | 200 MB cap, streaming inflate, worker thread |
| Event forgery on RabbitMQ (audit wave B) | `detection.completed` can already be forged by any service; PE-1 does not widen this: it signs the stored report with its source named. Network split and signed events stay on the wave B list |
| Viewer privacy | no IP or device data stored; account id or random guest session id; 90-day retention (D-17 C-2) |

No control here protects against a seller screenshotting someone else's work; §3 says so.

## 12. Test cases

Names follow `TestUsecaseName_Scenario_ExpectedResult`. Highlights; the plan maps each to a task.

- **Honesty:** zero compared ⇒ `not_covered`, never `passed`; partial budget ⇒ `partial`; legacy report without coverage ⇒ derived and marked; web: no "4/4", no green for `similarity_reference`; a repo test fails if a banned phrase returns.
- **Canonical hash:** golden vectors unchanged after adding the manifest; `file_root` golden vector shared by Go, browser and script.
- **Receipts:** tamper each field, swap order, drop one, wrong key, rotated key still verifies, `alg: none`, HS256 with the public key, wrong `typ`; concurrent issue gives one chain; duplicate delivery gives one receipt.
- **Anchoring:** foreign batch ignored, root mismatch ignored, failed then re-requested.
- **Catalogue files:** common-file rule, own assets excluded, soft-deleted excluded, size floor, counts only in public output.
- **Preview:** each error code has a fixture; path tricks; workflow with credentials (assert that none of the secret strings appear anywhere in DB, API, logs); watermark pixels differ from source; pending page never served; frozen or unlisted asset hides it; token expired, forged, other preview; owner vs stranger matrix.
- **PDF:** the 13 probe fixtures; filesystem closed; child killed on deadline; parent survives 20 hostile files in a row; no egress (container test tries Postgres, Redis, MinIO, metadata address, DNS).
- **Buyer check:** real zip, one byte changed, re-zipped with other compression (same canonical hash), backslash names, 201 MB refused.
- **Regression:** asset E2E (124 + images + licences + cart), escrow/dispute E2E, contracts (no diff), MCP guard and E2E, x402 unit tests, web, mobile, `gosec`, `govulncheck`.
- **Performance:** asset list and detail P99 within 10 % of the ADR-057 figures; evidence job for a 500 MB bundle measured; resource table filled with real numbers before enabling.

Coverage ≥ 80 % for new usecases.

## 13. Migration impact, rollout, rollback

- Additive migrations `0018`, `0019`. No existing column changes. Down migrations drop the new tables; anchored roots stay on chain but their receipts would be lost, so **down is refused while rows exist** unless forced by hand.
- Backfill is automatic and slow (20 per 10 min). Staging has 8 assets.
- Deploy order: ai-service (new kind, coverage) → asset-service and asset-worker → gateway → web. Old and new mix safely: every new field is optional.
- Enable order per environment: A (no flag) → `EVIDENCE_ENABLED` → `PREVIEW_ENABLED` → `PREVIEW_PDF_ENABLED`; local first, then staging, **each with your approval**.
- Rollback: flags off hide B–D at once; old images run against the new schema. Part A's copy has no rollback on purpose.
- Cost: $0. Fuji gas about 21.5k per anchor batch. RAM: + about 15 MB for the idle renderer parent, up to 768 MB while a PDF renders.
- RAM headroom on the VPS today: 7.7 GB available.

## 14. Decisions for you in this spec

| # | Decision | Recommendation |
|---|---|---|
| S-1 | Assets with no similarity coverage stay listable; the report says so | yes (no rule change) |
| S-2 | `catalogue_files` only informs, never blocks | yes |
| S-3 | Guests may open watermarked previews with a 15-minute token; access is logged | yes |
| S-4 | Stop sending `detection_level` publicly | yes |
| S-5 | `pdf-renderer` as a secret-less sidecar called directly by asset-worker (like ClamAV) | yes |
| S-6 | asset-service `go` directive 1.25.0 → 1.26.0, and the two PDF dependencies, in Part D only | yes, after G0 |
| S-7 | G0: one probe run on the VPS | yes |
| S-8 | Near-duplicate index of Prova's own catalogue as its own project (VS-1), after PE-2 | yes |

## 15. Known limitations after PE-1

- Originality is still not established for modified copies, TypeScript, Dart, images or documents.
- A receipt proves what Prova's worker recorded, not that the recording was right.
- Only one PDF, 12 images and one workflow per preview.
- Automatic screenshots, video, Office files and interactive previews are not available.
- Ownership on chain still does not move the platform account when the ERC-721 is transferred (audit G4).
