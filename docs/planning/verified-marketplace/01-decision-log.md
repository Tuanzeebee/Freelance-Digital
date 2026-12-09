# Verified marketplace: decision log

One row per decision. Do not re-ask a row marked Approved or Directed. Next free ADR number: 066 (065 = PE-2).

## Approved by the owner

| # | Decision | Date |
|---|---|---|
| D-1 | No fixed deadline. Correctness, security and production quality first. PE-1 and PE-2 before anything else. | 01/12/2026 |
| D-2 | Raw HTML/CSS/JS: screenshots or video by default; interactive only by explicit seller opt-in per asset, with a clear source-exposure warning; never promise complete source protection; preview origins isolated from Prova's login and application domains. | 01/12/2026 |
| D-3 | No external sandbox provider now; extra infrastructure budget $0; no seller source to a third-party execution provider without explicit approval. PE-3 and PE-4 stay future phases. Before them: compare E2B, Cloudflare Sandbox and a second VM on security, ARM64, network isolation, source privacy and actual cost, then ask for a provider and a monthly cap. | 01/12/2026 |
| D-4 | Preview domain: `provaspace.me`, **only after the owner confirms DNS ownership and access**. Untrusted seller content is never served from `provaspace.app`. | 01/12/2026 |
| D-5 | PDF: server-side `go-pdfium` + `wazero`, subject to the validation in the PE-1 spec (ARM64, licences, memory/CPU, parsing security, isolation, failure handling). No dependency is added before the spec and plan are approved. | 01/12/2026 |
| D-6 | Preview Engine design direction approved. **Not** implementation approval: decision log → PE-1 spec → separate plan → owner approval of both → code. | 01/12/2026 |
| D-7 | Fix the false-positive verification issue before presenting verification as trustworthy. | 01/12/2026 |
| D-8 | Preserve AssetRegistry, marketplace, MCP and x402. No contract change and no staging/production deploy without explicit approval. | 01/12/2026 |
| D-9 | TEE and ZK stay out of the critical path until a concrete use case justifies them. | 01/12/2026 |
| D-10 | Every verification result states what was checked, what was not checked, and what it does not prove. | 01/12/2026 |

### Round 3 (01/12/2026): Part A approved, the rest of the plan is not

| # | Decision |
|---|---|
| D-11 | **Part A approved. Parts B to E are not approved.** Stop after Part A with tests, changed files, evidence and deployment risks. |
| S-1 | YES. Assets without similarity coverage stay listable; the report says clearly "Not checked". |
| S-2 | YES. Byte-identical matches are warnings, never an automatic rejection; a hash match alone never implies copyright infringement. |
| S-3 | YES, with signed and expiring tokens, rate limits, access logging, no shared authentication cookies. (Part C) |
| S-4 | YES. Remove unsupported "Safe" claims; audit web, mobile, API, MCP and public documentation; state whether installed mobile binaries need an update. |
| S-5 | DEFERRED. No PDF renderer until isolation, limits and VPS compatibility are approved. |
| S-6 | DEFERRED. No Go upgrade and no dependency before the PDF phase is approved. |
| S-7 | DEFERRED. No resource-intensive PDF test on production without a separate risk assessment and explicit approval; isolated staging validation first. |
| S-8 | YES. VS-1 after PE-2; disclose that modified or near-duplicate copies are not detected yet. |
| D-12 | A result is never PASS when no meaningful check ran. This **overrides** the plan line "verdicts unchanged": a detection that compared nothing is stored and reported as `NOT_COVERED`. The asset status and listing rules still do not change (S-1). |
| D-13 | `provaspace.app` stays the primary site and login origin. `preview.provaspace.me` is reserved for the Live Preview Engine; `provaspace.me` is a separate security boundary for untrusted seller content. No cookie, credential or session token is shared between the two. Owner confirms ownership and DNS control. DNS and domain isolation are PE-2 work, after its security specification is approved; nothing is configured in PE-1. |

## Directed by the preview module (01/12/2026)

| # | Direction |
|---|---|
| M-1 | Live preview is a core feature: unified engine, strategy per asset type, not everything in Docker |
| M-2 | Plain containers are not a security boundary; seller code never runs in the main environment |
| M-3 | Evidence levels stay separate (integrity, build, execution, TEE, ZK); no single badge |
| M-4 | Static previews are the low-cost default; measure before production limits; no Kubernetes |
| M-5 | Integrated into the existing listing and detail pages |
| M-6 | Watermark and download limits are described as deterrents |

### Round 4 (02/12/2026)

| # | Decision |
|---|---|
| D-14 | **Part A approved** after its report (branch `feature/verified-marketplace`, HEAD `3442749f`). Parts B to E stay unapproved. |
| D-15 | **Part B plan approved** (`docs/superpowers/plans/2026-12-02-verified-pe1-part-b.md`) with B-1…B-6 as recommended: Anvil for local anchoring, Fuji only at an approved staging deploy; a separate Ed25519 evidence key; malware `full` only when every byte was read and the version recorded; `catalogue_files` ≥ 64 bytes, common at ≥ 5 owners, warning with counts, ids for moderators only, never a status change; backfill 20 assets per 10 min; browser bundle check up to 200 MB. Stop at STOP B. |
| D-16 | **Part B approved** at STOP B (02/12/2026, branch `feature/verified-evidence`, HEAD `52cc721c`). Push and PR later. Staging deploy and the first Fuji transaction only after the whole programme is finished. Next: plan Part C. |
| D-17 | **Part C architecture approved with changes** (02/12/2026): C-1 random 15-minute Redis keys scoped to asset, preview version and resource; disable, unpublish, delete or a new version revoke every key at once; guest key endpoint rate-limited. C-2 view log = account id or guest session id + time only, no IP or device fingerprint, 90-day retention. C-3 no image is pre-selected: the seller sees candidate thumbnails, ticks up to 12, confirms, and confirms again before publishing. C-4 a new bundle version invalidates the previous version's previews at once; no automatic re-render; stale workers cannot write. C-5 disable from the existing admin asset panel with a required reason; admin id, time and reason recorded; immediate. C-6 workflow allowlist (id, name, type, position, connections); the seller reviews the whole diagram and confirms; option to replace names with generic labels. C-7 only ai-service and gateway outside asset-service; content-type sniffing, size and dimension caps, decompression-bomb guards, guest rate limits, fail-closed NSFW. `P1_RENDER` binds asset id, bundle version, input bundle hash, preview hash, selected sources, renderer version, watermark policy and render time. `PREVIEW_ENABLED=false` by default; no deploy, no Fuji, no new dependency; stop at STOP C with evidence. |
| D-18 | **Part C approved** at STOP C including the hardening (02/12/2026, branch `feature/verified-preview`, `aa51e82f..b2ab9002`). **Part D plan approved** (`docs/superpowers/plans/2026-12-02-verified-pe1-part-d.md`): D18-2 (S-7) run G0 once on the Oracle VPS exactly as Task D0 (arm64 probe + 13 fixtures in `/tmp/g0`, `systemd-run` MemoryMax=768M, CPUQuota=50%, PrivateNetwork=yes, about two minutes, gateway measured before and during, everything removed after; no container, config or app on staging changes); D18-3 (S-5) `pdf-renderer` is a secret-less sidecar asset-worker calls over an internal network; D18-4 (S-6) asset-service `go 1.26.0` + go-pdfium v1.21.5 + wazero v1.12.0, only after G0 passes, no other dependency; D18-5 the first 20 % of the pages (1..5), no page picker; D18-6 buyers get a separate "Tài liệu / Document" tab; D18-7 renderer metrics only in the log; D18-8 `PREVIEW_PDF_ENABLED=false` (default) hides published PDF previews at once, old keys 403, images and workflow unchanged. Native execution, branch `feature/verified-pdf` from `feature/verified-preview`; stop after G0 with its numbers (fail ⇒ Part D closed, alternatives reported) and at STOP D. No deploy, no Fuji, no staging change except the G0 probe. |
| D-19 | **G0 passed** (02/12/2026, owner): every numeric limit met on the VPS; the gateway criterion reads "P99 during a render < 10 ms and under the ADR-057 target" (measured 3.4 ms during, 1.0–1.5 ms before). D18-4 applies: add go-pdfium v1.21.5 + wazero v1.12.0 and continue D1–D4. |
| D-20 | **Part D approved** at STOP D (03/12/2026, owner, after a manual test on the local stack; branch `feature/verified-pdf`, `48fcac41..a35d7e51`): G0, local resources, isolation script ISOLATED, `e2e_preview.py` 84/84 with the flag on, regression with the flag off green. Next: Part E plan on `feature/verified-close` from `feature/verified-pdf`. |
| D-21 | **Part E plan approved** (03/12/2026, owner, `docs/superpowers/plans/2026-12-03-verified-pe1-part-e.md`), E-1…E-6 as recommended: merge `origin/main` into `feature/verified-close`; `asset_preview_failures_total{strategy,code}` + Grafana `asset-preview.json`; the CLAUDE.md/AGENTS.md line as written; ADR-064 Accepted only at STOP E; k6 local A/B against `main` (within 10 % or 0.5 ms, flags off and on); one suite at a time, Go tests in Docker, mobile analyze + test. No push, PR, deploy or Fuji; STOP E asks each separately. |
| D-22 | **Part E approved** at STOP E (03/12/2026, owner; branch `feature/verified-close`, `0fbca5e5..4437288c`): full regression, rollback drill on the `main` image with schema 0020, MCP E2E, k6 E-5 pass on the paired profiled run. ADR-064 Accepted. (a) push and open stacked PRs: #134 (A) → B (`feature/verified-evidence`) → C (`feature/verified-preview`) → D/E (`feature/verified-close`); (b) staging deploy with all flags off only after the PRs merge (cd-staging); (c) flags on staging and the first Fuji anchor: ask again after (b). |
| D-23 | **PE-2 plan approved** (04/12/2026, owner, `docs/superpowers/plans/2026-12-03-verified-pe2.md`): Q1–Q8 of 03/12 stand; the owner delegated R-1…R-10 to the recommendations and asked not to be re-asked: R-1 sessions at `<label>.provaspace.me` ($0 wildcard); R-2 no moderator pre-approval for site previews (report + disable + access log); R-3 limits as listed (site ≤ 50 MiB / 2,000 files / 10 MiB per file, 30 sessions/day/viewer of 15 min, office ≤ 20 MiB, intermediate PDF ≤ 10 MiB); R-4 mobile read-only page viewer in Part A; R-5 PDF page rule for office; R-6 office-renderer image (LibreOffice + fonts) approved; R-7 `.wasm` allowed; R-8 G-A on the VPS deferred to Part C and asked there (no staging host change in A/B); R-9 new private bucket `asset-previews`; R-10 `preview_views.outcome` in migration 0021. Execution native, STOP after each part; push/PR may be done and reported, never merged by Claude; Cloudflare/DNS/certificate, staging and production steps asked separately. |
| D-24 | **PE-2 Parts A and B approved** (04/12/2026, owner; Part A at STOP A "Duyệt", Part B at STOP B: "Duyệt Part B rồi push nhánh và mở PR, để Part C làm sau"). `feature/verified-pe2` merged with `origin/main` (511b783a), pushed, PR into `main`; the PR also carries PE-1 Parts B–E, which never reached `main` (#134 merged before #135–#137 landed in their stacked bases). Parts C and D: owner delegates the choices to the recommendations; every external step (Cloudflare/DNS/certificate, VPS gate G-A, staging secrets, staging/production deploy) is asked in one list. ADR-065 stays Proposed until STOP D. |
| D-25 | **PE-2 Part C/D external steps, asked once** (04/12/2026, owner): Claude may, over SSH on the staging VPS only, run gate G-A (office-renderer once on the Oracle A1, measure, remove), generate the staging secrets `PREVIEW_SITE_KEY` and `PREVIEW_GATEWAY_MINIO_PASSWORD` on the server (never printed, never in git), deploy staging with both flags off (C4), then enable `PREVIEW_OFFICE_ENABLED` and, once DNS and certificate are in place, `PREVIEW_SITE_ENABLED`, with a real-browser smoke test (C5). Cloudflare: Claude writes the exact steps (proxied wildcard `*.provaspace.me` → VPS, Origin CA certificate for `provaspace.me` + `*.provaspace.me`), the owner does them in the dashboard, Claude places cert and key on the server. CLAUDE.md/AGENTS.md line approved. Public Suffix List: Claude drafts the PR, the owner opens it. Production untouched. |
| D-26 | **PE-2 STOP C and STOP D approved; ADR-065 Accepted** (05/12/2026, owner). PR #141 merged into `main` by the owner (438c1d5d; carries PE-1 B–E and PE-2 A–D). Staging: enable the PE-1 flags (`EVIDENCE_ENABLED` with the first Fuji anchor, `PREVIEW_ENABLED`, `PREVIEW_PDF_ENABLED`), then `PREVIEW_OFFICE_ENABLED`, each with a check (answers E (c) of D-22 b). `PREVIEW_SITE_ENABLED` waits for the domain: `provaspace.me` is registered at Namecheap, so its nameservers move to Cloudflare first (C1 unchanged), then the Origin CA certificate. Public Suffix List later (owner). |

## Open: needs the owner

| # | Question |
|---|---|
| E | (c) staging flags EVIDENCE → PREVIEW → PREVIEW_PDF and the first Fuji anchor, asked again after the staging deploy (D-22 b); also open from Part E: p5 needs `TRUNCATE assets CASCADE`, ApplyDetection HOLD bypass fix, blockchain-service govulncheck bumps |

## Fixed by earlier ADRs (not re-asked)

| Source | Rule |
|---|---|
| ADR-011 | VietQR is the only real-money rail; crypto is Fuji demo |
| ADR-060 Q3/Q5 | No MCP tool edits or publishes; Credit spending needs a human |
| ADR-063 D1 | Avalanche is the trust layer, not the money layer |
| ADR-003 | Seller signs `register()`; the backend never sends it |
| ADR-050 | License tiers, slots, codes |

## Parked for later rounds

- Round 2: tool hosting model, tool payments, ownership semantics of the ERC-721 vs licence, new asset types and formats.
- Round 3: TEE workload, ZK property, contract changes, scaling.
- VS-1: near-duplicate index over Prova's own catalogue (see audit G12). Needs its own spec.
