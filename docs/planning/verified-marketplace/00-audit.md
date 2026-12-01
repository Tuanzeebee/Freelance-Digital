# Verified marketplace: Phase 0 audit

Date 01/12/2026. Code read at `origin/main` `cbe8bfba`. Staging read-only probe the same day (aggregate counts, public file trees, container stats). Nothing was changed.

Labels: **LIVE** runs on staging · **CODE** in repo, off or partial · **NONE** does not exist · **EXT** needs infrastructure we do not have.

## 1. What exists

| Area | Status | Evidence |
|---|---|---|
| Upload, zip guards, ClamAV fail-closed, AES-256-GCM originals | LIVE | asset-service HANDOVER; `internal/usecase/zip.go`, `internal/crypto/envelope.go` |
| Canonical content hash (name + length + bytes, sorted) on chain | LIVE | `zip.go`, `AssetRegistry.register` |
| AssetRegistry v3, ERC-721, seller signs, EIP-712 attestation | LIVE (Fuji) | ADR-063 D5 |
| Public `/verify?asset=` reading the chain without Prova | LIVE | ADR-063 D4; it never takes a file, so a buyer cannot check the download itself |
| Merkle anchoring of hash chains (order, case, job contract) + in-browser verifier | LIVE | `blockchain-service/internal/anchor`, `apps/web/lib/verifyProof.ts` |
| Ed25519 signed receipts (kid, rotation) | LIVE, internal only | `packages/go-auth/receipt.go`: service audience, 24 h expiry, keys by env, no public key endpoint |
| Integrity re-check of sealed originals | LIVE | `integrity_usecase.go` (dispute) |
| MCP server + OAuth 2.1 AS | LIVE | 13 tools; no tool searches, reads or verifies a digital asset |
| x402 v2 exact scheme, own facilitator | LIVE (Fuji testnet USDC) | one hard-wired resource, one price, one payTo |
| License tiers, codes, `/licenses/:code` | LIVE | ADR-050 |
| Preview | LIVE but static metadata only | file tree, README, approved images |
| `fingerprintRoot`, `cid` on chain | CODE, always empty | `registrar.go`: root zero, CID empty |
| Chain listener (AssetTransferred → platform) | NONE | `internal/listener` is an interface without an implementation |
| GitHub source import | NONE | GitHub is login only |
| Sandbox / build runner / preview origin | NONE | |
| TEE, ZK | NONE / EXT | |

## 2. Staging facts

- VM: 2 × Neoverse-N1 (Ampere A1), 11.9 GB RAM, 7.7 GB available, load 0.05, 69 GB disk free. **No `/dev/kvm`**, runtimes `runc` only, not rootless, one flat Docker network.
- 29 accounts, 1 entitlement, 1 issued license. 4 LISTED assets + 2 PASSED drafts.
- Those 6 assets: 3 image packs, 1 static HTML/CSS/JS, 1 Vite React app, 1 multi-service app with Prisma. No Next.js app. Small sample, mostly team data.
- **All 4 LISTED assets: `files_scanned = 0`, verdict `PASS`, level `safe`.** The multi-service TypeScript app: 3 scanned, 129 skipped, `PASS`.
- Cause: `EXT_LANG` (module3 `config.py`) has no `.ts .tsx .jsx .dart .swift .vue .svelte .sol`, and `decide(None, ...)` returns `PASS`.

**Correction (01/12, after reading the index code).** An earlier note said adding the missing grammars would fix this. It would not:

- The similarity index on staging holds 15,429 files, all from research datasets built offline (`module3_code/src/pipeline/index_build.py`). **No Prova asset is ever added to it** (`consumer.py`: "Buoc 3 wires the real mapping when REGISTERED assets get indexed" was never done). So even a `.py` or `.java` asset is never compared with another seller's asset, except for the exact bundle hash.
- The product page shows every buyer a hard-coded "Verification report, 4/4 passed" (`AssetDetailsView.tsx`), including "Compared against the catalogue to block copies". No evidence is read. Other public copy repeats it (landing, docs, marketplace header, upload step); some copy also says IPFS CID and a winnowing Merkle root are on chain, and both fields are always empty.

## 3. Gaps found

| # | Gap | Consequence |
|---|---|---|
| G1 | "Safe" is returned when nothing was compared | The word "verified" is not backed by evidence for JS/TS/Dart/image/document assets |
| G2 | Buyer cannot check a downloaded file against the chain | The strongest existing proof is unusable by the person who paid |
| G3 | No publicly verifiable platform signature | Receipts are service-to-service only |
| G4 | ERC-721 transfers change the on-chain owner only | `assets.owner_id`, listing, payout and `seller_wallet` do not follow |
| G5 | Buying mints or records nothing per buyer on chain | Licence proof depends on Prova's DB (+ anchored order chain) |
| G6 | x402: no reservation between verify and settle | N concurrent requests with one signature all run upstream; all but one settle revert and cost relayer gas (read from code, not reproduced; also candidate in the 27/11 audit) |
| G7 | Flat network; Redis without a password; `/x402/*` and ai-service unauthenticated; one shared `INTERNAL_HMAC_SECRET`; MinIO root creds in services | Any code execution on the host reaches everything (27/11 audit, wave B, still open) |
| G8 | ASSET_KEK, KYC_ENC_KEY, registrar, anchor and relayer keys live on the same VM | A sandbox escape there is a total loss, KYC data included |
| G9 | `asset_type` has 4 values (DB CHECK), zip only, 10 MB per member, 2,000 files | PDF, slides, design, API/SaaS assets do not fit; large documents are refused |
| G10 | Zip names with backslashes are accepted (`cosmetics-dashboard\README.md` on staging) | A static preview server must normalise names before serving |
| G11 | CSP is report-only; HSTS `includeSubDomains`; session cookies on the main site | User content on `*.provaspace.app` would be same-site with the workspace |

| G12 | The similarity corpus contains no Prova asset | Cross-seller copying is only caught when the whole bundle is byte-identical |
| G13 | The "4/4 passed" report is hard-coded in the web app | A false public claim on every listing today |

## 4. Hard constraints

- ADR-011/054/063: real money is VietQR only; crypto is Fuji, labelled, no exchange rate. x402 cannot be a real-money rail in Vietnam without a new ADR and legal advice.
- ADR-060: no MCP tool edits or publishes; Credits need a human confirmation.
- Oracle halved the Always Free A1 allowance to 2 OCPU / 12 GB in mid-2026, so ADR-057 D8 (free upsize to 4/24) is no longer available.
- Ampere A1 has no TEE. zkVM Groth16 proving is reported as x86-only. Both are EXT.
- CLAUDE.md: no new dependency and no stack change without asking.
