# AI fills the asset upload form from the bundle — design

Status: APPROVED by the owner 07/12/2026 with D1–D6 as recommended in the plan (bar at the top of
the form, review before filling, license/price only when the README states them, a new category saved
as `other` + the AI's name, 50 Credits, local E2E with a stand-in OpenAI server). Branch
`feature/asset-ai-fill` (from main 4f5e1f60).

## 1. What the owner asked

In the asset upload form, the seller picks the .zip first. The system reads it, the AI fills the form
(title, description, category, asset type, tags; a new category when none fits) and the run costs AI
Credit. Loading, network loss and errors behave like "Tạo job từ tài liệu" in the job posting form
(ADR-059 §4.4, `JobImportPanel` + `AiConfirmDialog`).

## 2. What already exists (no change needed)

- billing-service: action `asset_draft_fill`, 50 Credits, input ≤ 8,000 characters (migration 0010).
  The web's `POST /billing/ai/generations` accepts any enabled action; only MCP quotes are limited.
  Hold, refund on failure, idempotency key and the 1.5 s poll are those of every paid AI run.
- ai-service: prompt and schema for `asset_draft_fill` (title, description, category from the 10
  seeded slugs, asset type, ≤ 10 tags, license and price only when stated, `missing`, and a baseline
  `reference_price_vnd` when no price is stated). Built for MCP (ADR-060 §9.4).
- web: `AiConfirmDialog` (confirm the cost, running, failed + refunded, offline retry with the same
  key, resume after a reload), `JobImportPanel` (pick → reading → ready → run), `JobAiSuggestions`
  (review: tick, Keep/Replace on filled fields, "cần xác nhận" when the AI found nothing).
- web: the browser already reads the ZIP central directory and inflates members
  (`lib/bundleHash.ts`), and the form already saves a typed category as `other` + a tag.

## 3. Design

### 3.1 Where it sits
A bar at the top of step 1 of the upload form: "Tải gói lên để AI điền giúp" with the cost
(50 Credit). Picking a .zip there also sets it as the form's bundle (section "Gói mã nguồn"), so the
seller picks the file once. The existing bundle picker stays for sellers who skip AI.

### 3.2 Reading the bundle (free, in the browser, nothing uploaded)
`readBundleDigest(file)` builds the text the AI reads, at most 8,000 characters:
1. the file tree: up to 150 paths, shallow first, without `node_modules/`, `.git/`, `vendor/`,
   `__pycache__/`, build caches; with the total file count;
2. the root-most `README*` (`.md`, `.txt`, none), up to 4,500 characters;
3. manifests, each trimmed: `package.json` (name, description, keywords, dependency names only),
   `pubspec.yaml`, `composer.json`, `requirements.txt`, `go.mod`, `Cargo.toml`, an n8n workflow
   JSON (name and node types only), the root `index.html` `<title>`.
Only these whitelisted names are opened (each ≤ 256 KB inflated), so `.env`, keys and source code
never reach the AI. Errors: not a zip, encrypted, unsupported compression, corrupt, nothing readable.

### 3.3 The paid run
`AssetImportPanel` mirrors `JobImportPanel`: states pick / reading / ready / error / resume, then
`AiConfirmDialog` with action `asset_draft_fill` and the digest as input. Its loading, offline,
failure-with-refund and resume texts are the job panel's, worded for an asset.

### 3.4 Review, then fill
The result opens a review panel like the job one: every field the AI returned is a row with its
status (found / inferred / unclear) and reason; rows with a value are ticked, fields the seller
already filled show Keep / Replace (Keep by default), fields with no value say "cần xác nhận".
"Điền vào form" applies the ticked rows: title, description, category, asset type, tags (merged,
≤ 10), and license + price only when the bundle stated them. `reference_price_vnd` is shown as a
hint next to the price, never filled.

### 3.5 New category
ai-service `asset_draft_fill` gains `category.new_name` (≤ 40 characters, in the output language):
when no seeded category fits, the AI answers `value: "other"` with a short name. Applying it sets the
form's category to `other` with that typed name, which the form already saves as a tag. A `new_name`
next to any other value is dropped. No new category is created in the database (admins own that).

## 4. Out of scope
Images and previews (already their own sections), price recommendation changes, MCP drafts (they
ignore `new_name`), mobile.

## 5. Testing
ai-service pytest for `new_name`; web vitest for the digest (made with `makeZip`), the output guard
and apply, the panel states (reading, error, offline, failed + refund, resume) and the form wiring;
tsc, lint. Local E2E on p3e2e with a stand-in OpenAI server (`OPENAI_BASE_URL`, test only): Credit
charged 50, form filled, failure refunds 50. The real model is tried on staging by the owner.

## 6. As built (07/12/2026)

- The panel has no file picker of its own: the bar picks the .zip (and sets the bundle); the panel takes it as `file`.
  `AssetAiSuggestions` takes the whole form and the category list instead of `current`/`filled`;
  `applyAssetPicks(picks, form)` gets the listed slugs through `buildAssetRows(output, slugs)`.
- License and price are one review row, "Giấy phép & giá": a stated tier turns on, with the stated price if there is one.
  A price without a stated tier is not applied. "Filled" means that tier is already on.
- Dependency and build folders (`node_modules/`, `dist/`, `build/`, `.git/`, `__MACOSX/`…) are left out of the tree;
  JSON files near the root are opened only to check for an n8n workflow, and only its name and node types are kept.
- The bar is hidden when an uploaded asset is reopened (picking a .zip there would replace its bundle).
