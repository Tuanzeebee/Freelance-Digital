# AI fills the asset upload form from the bundle — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The seller picks the asset .zip at the top of the upload form; the browser reads a digest of it, a paid `asset_draft_fill` run (50 Credits) maps it to the form, and the seller reviews and applies the result.

**Architecture:** Free digest in the browser (no upload) → the existing billing generation pipeline → ai-service `asset_draft_fill` (gains `category.new_name`) → a review panel that patches the form. Loading, offline and failure handling come from `AiConfirmDialog`, as in the job import.

**Tech Stack:** Next.js 14 + TypeScript + Vitest (web), Python 3.11 + pydantic + pytest (ai-service).

**Spec:** `docs/superpowers/specs/2026-12-07-asset-ai-fill-design.md`

## Global Constraints

- No new dependency. No billing-service, asset-service or migration change.
- Digest ≤ 8,000 characters (`billing.ai_actions.max_input_chars` of `asset_draft_fill`).
- Only whitelisted file names are opened from the ZIP, each ≤ 256 KB inflated; never `.env*`, keys or source.
- Nothing reaches the form until the seller presses "Điền vào form"; a filled field changes only on Replace.
- License and price are applied only when the AI marked them `found`.
- UI work goes through the frontend-design and impeccable skills; screenshots light/dark, desktop and 390 px.
- Vietnamese UI copy first, English second (`t(lang, vn, en)`).

## Review Focus

1. A ZIP whose README is in a sub-folder (`project/README.md`) or missing: the digest still has the tree and manifests; the AI still runs.
2. A ZIP with a 40 MB `package-lock.json` or a huge README: never inflated past 256 KB, digest stays ≤ 8,000 characters.
3. The seller already typed a title, then runs AI: the title row shows Keep / Replace, Keep by default.
4. Network drops after "Dùng 50 Credit": the same idempotency key is retried, Credits are held once, the page says what the job panel says.
5. AI proposes `other` + `new_name` "Chatbot": the category field shows "Chatbot" as the typed category and the asset saves as `other` with the tag.

---

### Task A1: ai-service — `category.new_name`

**Files:**
- Modify: `services/ai-service/app/assist/schema.py` (`AssetCategoryF`, `parse_output`)
- Modify: `services/ai-service/app/assist/prompts.py` (`asset_draft_fill`)
- Test: `services/ai-service/app/assist/tests/test_asset_draft_fill.py`

**Interfaces:**
- Produces: `category: {value, status, reason, new_name: str | None}` in the `asset_draft_fill` output; `new_name` is non-null only when `value == "other"`.

- [ ] **Step 1: failing tests**
  - `test_asset_draft_new_category_kept_with_other`: `value "other", new_name "Chatbot AI"` → kept.
  - `test_asset_draft_new_category_dropped_otherwise`: `value "web-app", new_name "X"` → `new_name` None.
  - `test_asset_draft_new_category_clamped`: 60 characters → 40.
  - `test_asset_draft_without_new_name_still_valid`: old replies (no key) parse, `new_name` None.
- [ ] **Step 2:** `pytest app/assist/tests/test_asset_draft_fill.py` → FAIL.
- [ ] **Step 3:** `new_name: Annotated[str, _clamp(40)] | None = None`; in `parse_output` drop it unless `value == "other"`. Prompt: the text may be a bundle digest (file tree, README, manifests); when no category fits use `other` and give `new_name`.
- [ ] **Step 4:** the same pytest → PASS; the whole `pytest` of ai-service green.
- [ ] **Step 5:** commit `feat(ai-service): asset_draft_fill may propose a new category name`.

### Task B1: web — bundle digest

**Files:**
- Modify: `apps/web/lib/bundleHash.ts` (export `readBundleMember`)
- Create: `apps/web/lib/assetImport.ts`, `apps/web/lib/assetImport.test.ts`
- Move: `makeZip` from `apps/web/lib/bundleHash.test.ts` to `apps/web/lib/testZip.ts` (test helper, shared by both tests)

**Interfaces:**
- Produces: `readBundleMember(file: Blob, path: string, maxBytes: number): Promise<Uint8Array | null>` (null when absent; reads at most `maxBytes` inflated bytes).
- Produces: `readBundleDigest(file: File): Promise<{ text: string; chars: number; truncated: boolean; files: number }>`; `MAX_ASSET_IMPORT_CHARS = 8000`. Throws `BundleError` (not_zip, encrypted, unsupported_method, corrupt) or `ApiError(422, 'EMPTY_DOCUMENT')`.

- [ ] **Step 1: failing tests** (ZIPs from `makeZip`):
  - tree lists shallow paths first, skips `node_modules/` and `.git/`, says the total count;
  - root README wins over `docs/README.md`; a README-less bundle still has tree + manifests;
  - `package.json` → name, description, keywords and dependency names, never versions of scripts;
  - n8n workflow JSON → name and node types only;
  - a 1 MB README is cut, the whole digest ≤ 8,000 characters, `truncated` true;
  - `.env`, `id_rsa`, `src/app.ts` contents never appear;
  - not a zip → `BundleError('not_zip')`.
- [ ] **Step 2:** `npx vitest run lib/assetImport.test.ts` → FAIL.
- [ ] **Step 3:** implement with `centralDirectory` + `memberStream` (read until `maxBytes`, then cancel the stream).
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5:** commit `feat(web): read a digest of the asset bundle for the AI`.

### Task B2: web — output guard and apply

**Files:**
- Create: `apps/web/lib/assetAi.ts`, `apps/web/lib/assetAi.test.ts`

**Interfaces:**
- Produces: `parseAssetAiOutput(raw: string): AssetAiOutput | null`; `buildAssetRows(o): AssetRow[]`; `applyAssetPicks(picks, form, categories): Partial<Form>` where `Form` is the upload form's (`title, description, category, customCategory, asset_type, tags`, plus the license tier price).

- [ ] **Step 1: failing tests:** bad JSON / unknown enum → null; `other` + `new_name` → `{category: 'other', customCategory: 'Chatbot AI'}`; tags merged with the form's, deduped, ≤ 10; license + price applied only when `found`; `reference_price_vnd` never applied; a row with value null is not applicable.
- [ ] **Step 2:** FAIL. **Step 3:** implement (pure, like `lib/jobAi.ts`). **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(web): map the asset AI draft to the upload form`.

### Task B3: web — `AssetImportPanel` and `AssetAiSuggestions`

**Files:**
- Create: `apps/web/app/components/marketplace/AssetImportPanel.tsx` (+ test), `AssetAiSuggestions.tsx` (+ test)

**Interfaces:**
- Consumes: `readBundleDigest` (B1), `parseAssetAiOutput`/`buildAssetRows`/`applyAssetPicks` (B2), `AiOptimizeButton` from `../billing/AiConfirmDialog` with action `asset_draft_fill`.
- Produces: `<AssetImportPanel lang initialFile resumeKey onBusy onClose onResult(raw) />`; `<AssetAiSuggestions lang output current filled onApply(patch) onClose />`.

- [ ] **Step 1: failing tests** (copy the job panel's cases): reading spinner; each `BundleError` and empty digest → its message; ready shows file name, size of the digest and "Dùng 50 Credit"; confirm → running text; failure → "Đã hoàn 50 Credit"; offline → the job panel's offline text; a saved run resumes after a reload; review: filled title Keep by default, Replace changes it, null rows say "cần xác nhận", Apply sends only ticked rows.
- [ ] **Step 2:** FAIL. **Step 3:** implement (frontend-design + impeccable; match `upload-asset.module.css`). **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(web): AI import panel and review for the asset upload form`.

### Task B4: web — wire into the upload form

**Files:**
- Modify: `apps/web/app/components/marketplace/UploadAssetView.tsx` (+ test), `apps/web/lib/tours.ts`

- [ ] **Step 1: failing tests:** the bar sits at the top of step 1 with the cost; picking a .zip there sets the bundle (section "Gói mã nguồn" shows it) and opens the panel; Apply fills title / category / tags; a new category shows as typed and is sent as `other` + tag on submit; the bar is hidden on a new version's form only if the owner says so (default: shown); the tour gains a step `upload-ai-fill` before `upload-details`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS; `npx vitest run` (all), `npx tsc --noEmit`, `npx eslint --ignore-pattern ".next-evidence/**"` green.
- [ ] **Step 5:** commit `feat(web): AI fills the asset upload form from the bundle`.

### Task C1: E2E, docs, PR

- [ ] p3e2e stack + a stand-in OpenAI server for local only (`OPENAI_BASE_URL`, returns a canned `asset_draft_fill` reply; kept in scratchpad, not committed): with `prova-smoke-deck.zip` and `react-todo-demo.zip` → panel → 50 Credit → review → form filled → upload passes; balance −50. Stand-in down → failed, +50 refunded, page says so. Browser offline after confirm → offline message, back online → result.
- [ ] Screenshots light/dark, desktop and 390 px of the bar, the ready panel, the confirm dialog, the review.
- [ ] HANDOVER asset-service map row; ADR-059 addendum (asset import uses the same pipeline); `graphify update .`.
- [ ] Push, PR into main with what was tested. No merge.

## Decisions for the owner (recommended first)

- D1 Entry: one bar at the top of step 1; the picked .zip becomes the bundle. (Alternative: a button next to the bundle picker in section 4.)
- D2 Review before filling, like the job import (rows with a value pre-ticked, filled fields Keep by default). (Alternative: fill empty fields at once with an Undo.)
- D3 License and price only when the bundle states them; the baseline reference price is shown as a hint.
- D4 New category = `other` + the AI's name (what the form does today for a typed category); no database category.
- D5 Cost: the existing `asset_draft_fill` price, 50 Credits.
- D6 Local E2E with a stand-in OpenAI server; the real model is tried on staging.
