# Verified marketplace: claims audit (Part A)

Date 01/12/2026. Branch `feature/verified-marketplace`, from `origin/main` `cbe8bfba`. Every public claim about verification was checked against the code that should back it. "Public" = web, mobile, API, MCP, x402, README, pitch page, store listing.

Guards that keep the removed wording out: `apps/web/lib/claims.test.ts` (web + `/pitch`), `apps/mobile/test/claims_test.dart` (mobile). Change those lists only together with this file.

## 1. What is true today

| Topic | Truth | Evidence in code |
|---|---|---|
| IPFS CID | No asset is on IPFS. Originals are AES-256-GCM files in MinIO. The on-chain `cid` is an empty string | `blockchain-service/internal/registrar/registrar.go:146` |
| `fingerprintRoot` | Always zero. No Merkle root of fingerprints is computed anywhere | same file; module3 exports none |
| Commit-reveal | `commit()` exists in the contract; no service or client calls it. The on-chain time is the registration time | search over `services/`, `apps/` |
| On-chain dispute status | `flagDispute` / `resolveDispute` exist; nothing calls them. A dispute does not lock the NFT and does not show on-chain | search over `services/` |
| `contentHash` | SHA-256 over file names + lengths + contents in sorted order. **Not** the SHA-256 of the zip. No public tool recomputes it, so a buyer cannot check a download yet | `asset-service/internal/usecase/zip.go` |
| `/verify?asset=` | Compares Prova's record with `AssetRegistry` in the browser. It shows the record is registered to a wallet. It takes no file | `apps/web/app/components/shared/AssetVerifyView.tsx` |
| Similarity | Compares code with one reference corpus of 15,429 research files. That corpus holds **no Prova asset** and nothing from the web. `.ts .tsx .jsx .dart .swift .vue .svelte .sol`, images and documents are not compared at all | `module3_code/src/config.py`, `detection/consumer.py` |
| Duplicate check | A byte-identical **whole bundle** is refused (unique constraint). Edited or near-duplicate copies are not detected (S-8) | asset-service repository + migration |
| Malware | ClamAV scanned the whole bundle at upload. The signature version was never stored. Demo originals (`SealDemoOriginal`) are not scanned | asset-worker |
| "Safe" | No check can say it | none |
| Image and document originality, build, runtime, dependencies, licences, secrets, authorship | Never checked | none |

## 2. Claims found and what was done

### Web (`apps/web`)

| Claim | Where | Truth | Action |
|---|---|---|---|
| "Verification report, 4/4 passed" on every listing | `AssetDetailsView` | Hard-coded; no evidence read | Replaced by `VerificationReport`, which reads `GET /assets/:id/verification` |
| Four green "Verified" ticks, "AI content analysis: structure and originality" | `UploadAssetView` step 3 | Hard-coded | Same report component |
| "AI originality check: compared against the catalogue to block copies" | `ui.tsx` `trustChecks`, marketplace header, upload steps | False | Renamed `listingSteps`; text says identical bundles are refused and code is compared with a reference corpus |
| "Every asset is AI-checked for originality", "Verified source code" | `AssetMarketplaceView` | False | Reworded |
| "Verified ownership", "SIWE-verified wallet" chips | `AssetDetailsView` | A database flag | Removed; the registration record and its explorer link stay |
| "AI verification", "Passed", "Verification error", "AI detected copied content" | `ui.tsx` | Overstated | "Comparing code", "Ready to register", "above the similarity threshold, not a copyright finding" |
| "SHA-256 + IPFS", IPFS tile in "Built with" | `HeroSection`, `LandingContent`, `StatTicker`, `PartnersSection` | Not on IPFS | Removed |
| Record holds fingerprint root + CID; "encrypt and store on IPFS"; commit is "earliest proof"; "asset is marked DISPUTED"; "compute SHA-256 of the bundle" | `DocsView` | False | Rewritten: the fields exist but are empty, commit and dispute status are not sent, a downloaded file cannot be checked yet. Part B (B7): a downloaded file is checked against the signed integrity receipt, in the browser up to 200 MB or with `scripts/verify_asset.mjs`; only once the asset has receipts |
| "Proof of ownership / bằng chứng sở hữu" | landing, SEO pages, tours, footer, `layout.tsx` | The chain holds a registration record, not proof of authorship | "Ownership record / bản ghi sở hữu" |
| "On-chain copyright protection / chống sao chép" | onboarding, `ClientLayout`, SEO | False | Removed |
| "Resold code is detected" | `seo-pages.ts` | Only identical bundles | Rewritten, with the limit |
| "The wallet owns exactly this content" | `VerifyNFTOwnershipView` | Registration of a hash | Reworded |
| Job attachment chip "Safe / An toàn" | `ClientPostJobView` | A malware scan passed | "Scanned / Đã quét" |
| "Absolute Legal Sourcing Commitments" | `TrustSection` (unreachable today) | Not a guarantee | Reworded |
| x402 "content duplicate check" | `McpPage` | Reference corpus only | States the corpus and the coverage |
| Admin "Detection verdict" | `adminQuery.ts` | Raw stored value | "Stored detection verdict (raw)" |
| "AI originality check", "against every listed asset", "proven first by commit time", "level safe" | `/pitch` page and its two sources | False | Reworded |

### API

| Claim | Action |
|---|---|
| `detection_level: "safe"` on every public asset, search hit and owner response | Field removed. Old search documents are re-encoded, so the field cannot leak from the index either |
| Verdict `PASS` when nothing was compared | New verdict `NOT_COVERED`; old rows are normalised on read (`EffectiveVerdict`) |
| No evidence endpoint | `GET /api/v1/assets/:id/verification`: six checks, each with status, coverage, checked, skipped, not_checked, evidence, does_not_prove; plus the eight things Prova never checks |
| Similarity answer and x402 answer said `safe` even for an unsupported language | `very_low`, or `not_compared` with a reason, plus `coverage` and `does_not_prove` |

### MCP

13 tools; none reads, lists, verifies or scores a digital asset, and no tool description makes a verification claim. Nothing to change. The agent-facing verification surface is x402 (above). A future MCP verification tool must return the same `Verification` object.

### Mobile

| Claim | Where | Action | Already-installed app |
|---|---|---|---|
| "kiểm tra trùng: safe" | project detail | Line and field removed | **Fixed by the server**: the field is no longer sent and the app hides an empty value |
| "Đã kiểm tra trùng lặp bằng AI" panel row | project detail | Removed | Only shown for built-in sample data; needs an update |
| "từ người bán đã xác minh" | marketplace | Removed | **Needs an update** |
| "xác thực on-chain, giao dịch an toàn" | marketplace | Reworded | **Needs an update** |
| "Đã xác minh" + tick icon on on-chain cards | asset cards | "Đã đăng ký", no tick | **Needs an update** |
| Attachment chip "An toàn" | job attachments | "Đã quét" | **Needs an update** |
| "An toàn hơn", "giao dịch an toàn", "làm việc an toàn" | home hero, onboarding | Removed | **Needs an update** |
| Seller status "Đang kiểm tra trùng lặp" | seller list | "Đang đối chiếu mã nguồn" | **Needs an update** |

**Conclusion (S-4).** The most misleading value ("safe") disappears from installed apps as soon as asset-service is deployed. The other strings are compiled into the app: the Play closed-test build 1.0.0 (4) keeps them until a new build is uploaded (next version code +5). The old build keeps working with the new API.

### Documents

| Document | State |
|---|---|
| `README.md` | Corrected: ownership record, unused contract fields, dispute lock not sent, MinIO instead of IPFS |
| `docs/store/google-play-submission.md`, `docs/policies/` | Checked; no verification claim |
| asset-service HANDOVER, 03 spec, `openapi.yaml` | Updated |

## 3. Left as they are, for the owner to decide

| Item | Why it was left |
|---|---|
| `EscrowView` "Transaction History" tab: simulated rows and a fake `prova.network/ipfs` link, reachable from the workspace | A fake-data screen, not a verification claim; removing it is a UI decision |
| `public/pitch` `demo.mp4`, `prova-unihack.pdf`, pitch script and Q&A | Recorded material for a finished event; changing it needs a new recording |
| `CLAUDE.md` / `AGENTS.md` list IPFS + Pinata in the stack | Project rule: the stack list is not changed without asking |
| `docs/ipfsread.md`, `docs/FLOWCHART.md`, `docs/research/*`, old ADRs, `PROJECT_ROADMAP.md`, `docs/onboarding.md`, `brief/` | Design history, not product claims |
| `admin_read.assets` shows the stored verdict (`PASS` for old rows) | Changing the view is a migration; Part A has none. The admin label now says "raw" |
| Dispute findings say "verified and sealed" / "verified at listing" (`dispute-service/internal/rules`) | The rule does re-hash the sealed file, so the finding is real; the word is loose. Module 06 is closed |
| x402 charges the same when the answer is `not_compared` | Price and paywall behaviour were to be preserved |
| SEO text lists music and design among sellable assets; the API accepts four types, zip only | Not a verification claim |
| `AdminDemoFlows`, `nft_ownership_screen` (mobile) | Labelled demo / shown only without an API |

## 4. Wording rules from now on

1. Say what was compared with what. Never "originality", "unique", "safe" or "verified" for an asset.
2. Green only for `passed` **and** full coverage. Everything else is amber or grey, always with words.
3. No total score, no single badge.
4. A chain record is "registered to wallet X on date Y". It is not proof of authorship.
5. A hash match is a warning about identical bytes. It is not a copyright finding.
