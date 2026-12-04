# Previews from the upload form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sellers choose watermarked previews in the upload form; Prova starts them when the bundle reaches `PASSED` and the seller reviews and publishes them at the end of the same form.

**Architecture:** Web only. The browser lists the ZIP's central directory to offer preview rows, keeps the seller's choice in the upload view's state, calls the existing preview APIs once the tracked asset is `PASSED`, and mounts the existing `PreviewManager` on the final screen.

**Tech Stack:** Next.js 14, TypeScript, React Query, Vitest + Testing Library (apps/web).

**Spec:** `docs/superpowers/specs/2026-12-05-upload-preview-design.md`

## Global Constraints

- No backend, migration or dependency change. Branch `feature/upload-preview` (worktree `D:/Cap2BlockChain/fd-verified`).
- Nothing becomes public without the seller's confirmation: publishing stays inside `PreviewManager`'s dialog.
- Site rows need the seller's own `site-v1` consent tick; never pre-ticked.
- Section title "Bản xem trước có đóng dấu" / "Watermarked previews"; switch off by default; placed directly under "Giấy phép & giá bán" in the side column.
- Row order: office, pdf, site, workflow, images. Default pick: the first row that is not `site`.
- Limits offered in the browser: office 20 MiB, pdf 10 MiB, workflow 2 MiB, image 5 MiB (server `entity.Max*Bytes`, `imaging.MaxBytes`).
- All copy through `t(lang, vi, en)`. UI work uses the frontend-design and impeccable skills (project rule).
- Native execution, TDD, ledger `.superpowers/sdd/2026-12-05-upload-preview/progress.md`; stop at each STOP for the owner; reports in Vietnamese.
- Web commands run in `apps/web`: tests `npx vitest run <file>`, types `npx tsc --noEmit -p .`.

## Review Focus

1. Bundles wrapped in one top folder (`react-todo-demo/dist/index.html`): the site root offered is `react-todo-demo/dist/`, the same string `site.Roots` returns, so the start call matches the server option (Task 2).
2. Site ticked without consent: no `createSitePreview` call, ever (Tasks 3 and 4).
3. The page opens or reloads with the asset already `REGISTERING`/`REGISTERED`, or polling re-renders the view many times: previews start exactly once per asset id (Task 4).
4. The bundle ends `HOLD`/`FAILED`/`REJECTED`: no preview call; rows say the bundle did not pass (Task 4).
5. Vietnamese file names stored as UTF-8 in the ZIP list and match the server's paths (Task 1).

---

## Phase 1: detection (no UI)

### Task 1: List a bundle's files in the browser

**Files:**
- Modify: `apps/web/lib/bundleHash.ts` (export a lister over the existing `centralDirectory`)
- Test: `apps/web/lib/bundleHash.test.ts` (extend)

**Interfaces:**
- Produces: `export interface BundleEntry { path: string; size: number }` and `export async function listBundle(file: Blob): Promise<BundleEntry[]>` — file entries only (no directories), names decoded as UTF-8, sizes = uncompressed size; throws `BundleError` like `hashBundle` on a non-ZIP or corrupt directory.

- [ ] **Step 1: Write the failing tests** in `bundleHash.test.ts`, building ZIPs with the helpers the file already uses:
  - `listBundle_ListsFilesWithSizes_SkipsDirectories`: a ZIP with `a/`, `a/index.html` (12 bytes), `a/deck.pptx` (30 bytes) → `[{path:'a/deck.pptx',size:30},{path:'a/index.html',size:12}]` (any order; compare sorted).
  - `listBundle_Utf8Names`: entry `tài-liệu/bài giảng.pptx` → that exact path.
  - `listBundle_NotZip_Throws`: `new Blob(['hello'])` → rejects with `BundleError` code `not_zip` (or the code `hashBundle` gives the same input; assert equal to it).
- [ ] **Step 2:** `npx vitest run lib/bundleHash.test.ts` → the three fail (`listBundle` is not exported).
- [ ] **Step 3:** Implement `listBundle` with `centralDirectory(file)`, `new TextDecoder('utf-8')` for names, skipping entries whose name ends in `/`.
- [ ] **Step 4:** Same command → all pass, existing hash tests still pass.
- [ ] **Step 5:** Commit `feat(web): list a bundle's files from its central directory`.

### Task 2: Detect preview rows

**Files:**
- Create: `apps/web/lib/previewDetect.ts`
- Test: `apps/web/lib/previewDetect.test.ts`

**Interfaces:**
- Consumes: `BundleEntry` (Task 1), `PreviewStrategy` from `lib/previews.ts`.
- Produces:
  - `export interface PreviewRow { strategy: PreviewStrategy; paths: string[] }` — `paths` are source files (office, pdf, workflow, images) or site roots ending in `/` (`'/'` for the top), in path order; roots shallowest first.
  - `export function detectPreviewRows(entries: BundleEntry[]): PreviewRow[]` — only strategies with at least one path, in the order office, pdf, site, workflow, images.
  - `export function defaultPick(rows: PreviewRow[]): PreviewStrategy | undefined` — first row whose strategy is not `site`.
  - `export interface PreviewChoice { strategy: PreviewStrategy; path: string }` (path = source path, or site root).

- [ ] **Step 1: Write the failing tests** (`detectPreviewRows_*`, `defaultPick_*`):
  - each type is detected by extension, case-insensitive (`.PPTX`, `.Pdf`, `.json`, `.webp`), and a file over its limit is left out (office 20 MiB + 1, pdf 10 MiB + 1, workflow 2 MiB + 1, image 5 MiB + 1);
  - no other filtering: hidden or odd paths are offered exactly as the server's `DetectOptions` offers them (it does not drop them), e.g. `a/.cfg/x.json` is a workflow candidate;
  - site roots: `react-todo-demo/dist/index.html` → `['react-todo-demo/dist/']`; `index.html` at top → `['/']`; two roots → shallowest first;
  - order of rows is office, pdf, site, workflow, images whatever the entry order;
  - `defaultPick` → `'office'` for the smoke deck, `'workflow'` for site + workflow, `undefined` for a site-only bundle and for `[]`.
- [ ] **Step 2:** `npx vitest run lib/previewDetect.test.ts` → fails (module missing).
- [ ] **Step 3:** Implement; extensions and limits as constants at the top of the file with a comment pointing at `preview_paths.go` and `entity/preview.go`.
- [ ] **Step 4:** Same command → pass.
- [ ] **Step 5:** Commit `feat(web): detect preview rows from a bundle listing`.

**STOP 1:** owner reviews Phase 1 (detection matches the server on the smoke bundles: run `detectPreviewRows(await listBundle(zip))` in a test against `prova-smoke-deck.zip` and `react-todo-demo.zip` copied into `apps/web/lib/__fixtures__/`, expected rows recorded in the ledger).

## Phase 2: UI

### Task 3: The choice section

**Files:**
- Create: `apps/web/app/components/marketplace/UploadPreviewChoice.tsx`
- Test: `apps/web/app/components/marketplace/UploadPreviewChoice.test.tsx`

**Interfaces:**
- Consumes: `PreviewRow`, `PreviewChoice`, `defaultPick` (Task 2); `SITE_CONSENT`, `SITE_CONSENT_VERSION` from `lib/previews.ts`.
- Produces: `export interface UploadPreviewValue { on: boolean; choices: PreviewChoice[] }` and
  `export function UploadPreviewChoice(props: { lang: Lang; rows: PreviewRow[] | 'unreadable' | undefined; value: UploadPreviewValue; onChange: (v: UploadPreviewValue) => void; disabled?: boolean })`.
  `rows === undefined` means no ZIP picked yet ("Chọn gói .zip để xem các loại có thể tạo"). A site choice is present in `value.choices` only after its consent box is ticked.

- [ ] **Step 1: Write the failing tests:**
  - switch off by default; turning it on with the deck rows yields `choices = [{strategy:'office', path:'prova-smoke-deck/prova-smoke-deck.pptx'}]`;
  - a row with several paths shows a select; picking another path updates that choice's `path`;
  - site row: ticking the row without consent does not add a site choice; ticking consent adds `{strategy:'site', path:'react-todo-demo/dist/'}`; unticking consent removes it;
  - `rows = []` shows "Gói này không có nội dung xem trước được" and calls `onChange({on:false, choices:[]})` when it was on;
  - `rows = 'unreadable'` shows the could-not-read message and no rows;
  - new `rows` (another ZIP) drop choices whose strategy or path is gone;
  - the images row shows the note "chọn tối đa 12 ảnh ở bước xem lại".
- [ ] **Step 2:** `npx vitest run app/components/marketplace/UploadPreviewChoice.test.tsx` → fails.
- [ ] **Step 3:** Implement with the form's existing `Section`-level styles (`upload-asset.module.css`) and `ui.tsx` controls; invoke frontend-design + impeccable before writing markup.
- [ ] **Step 4:** Same command → pass.
- [ ] **Step 5:** Commit `feat(web): choose watermarked previews in the upload form`.

### Task 4: Start the chosen previews once the bundle passes

**Files:**
- Create: `apps/web/app/components/marketplace/UploadPreviewReview.tsx` (hook part)
- Test: `apps/web/app/components/marketplace/UploadPreviewReview.test.tsx`

**Interfaces:**
- Consumes: `PreviewChoice` (Task 2); `previewOptions`, `createPreview`, `createSitePreview`, `previewErrorText` from `lib/previews.ts`; `ApiError` from `lib/api.ts`.
- Produces:
  - `export type StartResult = 'started' | 'exists' | 'unavailable' | 'not_passed' | 'failed'`
  - `export interface StartOutcome { strategy: PreviewStrategy; result: StartResult; message?: string }`
  - `export function useStartPreviews(assetId: string | undefined, status: string | undefined, choices: PreviewChoice[]): StartOutcome[] | undefined` — `undefined` until it has run.

- [ ] **Step 1: Write the failing tests** (`renderHook`, `vi.mock('@/lib/previews')`):
  - `status` `UPLOADING`/`SCANNING` → no API call, returns `undefined`;
  - `PASSED` → one `previewOptions` call, one `createPreview('a1','office','prova-smoke-deck/prova-smoke-deck.pptx')`, outcome `started`;
  - rerender 5 times and then move `PASSED → REGISTERING → REGISTERED` → still exactly one call of each (Review Focus 3); first render already `REGISTERED` → runs once;
  - chosen path not in the option's `source_paths` → called with `source_paths[0]`;
  - strategy absent from options → `unavailable`, no create call; `previewOptions` rejects with `ApiError` 404 → every choice `unavailable`;
  - `createPreview` rejects with `ApiError` 409 → `exists`; with 422 `PREVIEW_…` code → `failed` and `message = previewErrorText(lang, code)`;
  - site choice → `createSitePreview('a1','react-todo-demo/dist/')`; no site choice → never called (Review Focus 2);
  - `status` `HOLD`, `FAILED` or `REJECTED` → every choice `not_passed`, no API call (Review Focus 4);
  - `choices = []` → no call, returns `[]`.
- [ ] **Step 2:** `npx vitest run app/components/marketplace/UploadPreviewReview.test.tsx` → fails.
- [ ] **Step 3:** Implement; a `useRef<string>` holding the asset id it ran for guards re-runs; calls run in sequence (one render job per strategy, no burst).
- [ ] **Step 4:** Same command → pass.
- [ ] **Step 5:** Commit `feat(web): start chosen previews when the bundle passes`.

### Task 5: The review section at the end of the form

**Files:**
- Modify: `apps/web/app/components/marketplace/UploadPreviewReview.tsx` (component part)
- Test: `apps/web/app/components/marketplace/UploadPreviewReview.test.tsx` (extend)

**Interfaces:**
- Consumes: `StartOutcome` (Task 4), `PreviewManager({ lang, asset })`.
- Produces: `export function UploadPreviewReview(props: { lang: Lang; asset: Asset; outcomes: StartOutcome[] | undefined; onLater: () => void; onOpenEdit: () => void })`.

- [ ] **Step 1: Write the failing tests:**
  - title "Xem lại bản xem trước"; one line per outcome (`started` "Đang dựng", `exists` "Đã có bản xem trước loại này", `unavailable` "Loại này chưa dùng được trên Prova", `not_passed` "Gói chưa qua kiểm định", `failed` with its message);
  - renders `PreviewManager` for the asset (mock it and assert the `asset.id` prop);
  - "Để sau" calls `onLater`; a `failed`/`unavailable` row has a link calling `onOpenEdit`;
  - `outcomes === undefined` shows "Đang chờ kiểm định xong…" and still no publish control of its own.
- [ ] **Step 2:** Run the test file → the new tests fail.
- [ ] **Step 3:** Implement (frontend-design + impeccable).
- [ ] **Step 4:** Run → pass.
- [ ] **Step 5:** Commit `feat(web): review and publish previews at the end of the upload form`.

### Task 6: Wire it into the upload view

**Files:**
- Modify: `apps/web/app/components/marketplace/UploadAssetView.tsx` (state next to `form`; `listBundle` on file pick; `UploadPreviewChoice` after the `Section n={2}` licenses block; `useStartPreviews` fed by `uploadedStatus`; `UploadPreviewReview` when `listed && preview.on`)
- Modify: `apps/web/lib/tours.ts` (one step `upload-previews` in the `asset-upload` tour, after `upload-licenses`)
- Test: `apps/web/app/components/marketplace/UploadAssetView.test.tsx` (extend; create if absent with the file's existing test setup pattern)

**Interfaces:**
- Consumes: Tasks 1–5. Section `tour="upload-previews"`, numbered `n={3}` (`n` only sets `data-section` and the badge; no other section is renumbered).

- [ ] **Step 1: Write the failing tests:**
  - picking the deck ZIP shows the office row; turning the switch on and then reaching `PASSED` (mocked `useAsset`) calls `createPreview` once;
  - switch left off → no preview call at `PASSED` and no review section when listed;
  - listed with the switch on → `UploadPreviewReview` rendered; "Để sau" hides it;
  - the tour list contains `upload-previews` right after `upload-licenses`;
  - new-version mode ("Đăng phiên bản mới") behaves the same: the section shows and previews start for the new version's asset id.
- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement. The choice is not saved in the asset draft (`saveAssetDraft`): it lives only for this tab (spec 3.2).
- [ ] **Step 4:** Run the file, then the whole web suite `npx vitest run` and `npx tsc --noEmit -p .` → green.
- [ ] **Step 5:** Commit `feat(web): previews from the upload form`.

**STOP 2:** owner reviews the UI (screenshots light/dark, desktop and 390 px, from the local web against p3e2e) and the full web suite result.

## Phase 3: end to end

### Task 7: Local E2E, docs, then staging

**Files:**
- Modify: `services/asset-service/HANDOVER.md` (map row: upload-form previews), `apps/web/AGENTS.md` only if it lists marketplace components
- Ledger lines for every run

- [ ] **Step 1:** p3e2e stack up with all PE flags on (`stack-up.sh` + `switch.sh pe2 on` in the scratchpad) and the web dev server against it; in a real browser upload `prova-smoke-deck.zip` with the switch on (office pre-picked) and `react-todo-demo.zip` with site + consent: both previews start at `PASSED`, the review section shows them, Publish works with its dialog, the site trial runs on `<label>.preview.localhost`. Record in the ledger.
- [ ] **Step 2:** Same with the switch off: no preview created (DB `asset_previews` count unchanged for the asset).
- [ ] **Step 3:** Run `e2e_preview.py`, `e2e_office.py`, `e2e_site.py` once (regression; the API is unchanged) → green.
- [ ] **Step 4:** HANDOVER row; `graphify update .`; commit `docs(asset-service): upload-form previews in HANDOVER`.
- [ ] **Step 5:** Push and open a PR into `main` (allowed); do not merge. After the owner merges, CD deploys staging; repeat Step 1 on `https://provaspace.app` with the owner signed in.

**STOP 3:** report in Vietnamese: what changed, tests, E2E evidence, risks.
