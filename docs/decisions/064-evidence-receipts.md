# ADR-064: Signed, anchored evidence receipts for asset checks (PE-1 Part B)

- **Status:** Proposed (02/12/2026, branch `feature/verified-evidence`)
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

