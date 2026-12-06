# Previews from the upload form (design)

Status: design approved by the owner in chat (05/12/2026); spec waiting for review.
Builds on ADR-064 (PE-1 previews) and ADR-065 (Office and site previews). No backend change.

## 1. Problem and outcome

Today a seller uploads an asset, waits for it to be listed, then opens the edit page to create a
preview (`PreviewManager`). Most sellers never find it. Outcome: a seller can ask for previews
while filling in the upload form; Prova starts them as soon as the bundle passes its checks, and
the seller reviews and publishes them at the end of the same form.

Success: a seller who turns the option on and stays on the page ends the upload with every chosen
preview built and a Publish button in front of them, without opening the edit page.

## 2. Rules that do not change

- Nothing becomes public until the seller confirms (D-17). Changed 06–07/12/2026 by the owner: in
  the upload form the confirmation is the dialog shown when the switch is turned on, before the
  output exists; the previews are created with `auto_publish` and the server publishes each once
  READY. The edit page keeps review-then-publish (`PreviewManager`).
- Site previews need the `site-v1` consent ticked by the seller (ADR-065 B1). Images keep the
  seller's own pick of at most 12. Office/PDF keep 20 % of pages, 1 to 5.
- P1 receipts, moderation, watermarking, server flags: unchanged. The server stays the authority on
  what a bundle can be previewed as (`GET /assets/:id/preview-options`).

## 3. Design

### 3.1 The choice in the form

A new section in the form's side column, directly under "Giấy phép & giá bán": **"Bản xem trước có
đóng dấu"**, with a switch, off by default. The name differs from the existing "Ảnh xem trước (không
bắt buộc)" section, which holds listing images, not watermarked previews.

When the switch is on and a ZIP is picked, the section lists what the bundle holds, read in the
browser from the ZIP's central directory before upload (no file content is read):

| Row | Shown when the ZIP has | Control |
|---|---|---|
| Tài liệu văn phòng | a `.pptx .docx .xlsx .odp .odt .ppt .doc` | checkbox + the file to render (first in path order; a select when several) |
| PDF | a `.pdf` | checkbox + file select, as above |
| Bản chạy thử trang web | a directory whose top holds `index.html` | checkbox + root select (shallowest first) + the `site-v1` consent text and its own "Tôi hiểu và đồng ý" box; the row stays unchecked until consent is ticked |
| Sơ đồ workflow n8n | a `.json` | checkbox + file select |
| Ảnh trong gói | a `.png .jpg .jpeg .webp` | checkbox; note "chọn tối đa 12 ảnh ở bước xem lại" |

Pre-selection: the first row present in the order documents (Office, then PDF), site, workflow,
images; site is never pre-ticked because its consent is not. A bundle with no row shows "Gói này
không có nội dung xem trước được" and the switch turns off. Changing the ZIP recomputes the rows
and drops choices that no longer exist. Files over the server's limits are not offered (Office 20 MB, PDF 10 MB, workflow 2 MB, image 5 MB,
as `entity.Max*Bytes` and `imaging.MaxBytes`); the server still checks everything.

Detection in the browser mirrors `usecase.DetectOptions` and `site.Roots` only roughly (extension
and path); it decides what to offer, never what is accepted.

### 3.2 Starting the previews

The choices live in the upload view's state (not in the asset draft: a draft can outlive the
tab). When the tracked asset first reaches `PASSED` (or later states), the form:

1. fetches `preview-options` for the asset;
2. for each chosen row whose strategy is in the options, calls `createPreview(asset, strategy,
   path)` or, for a site, `createSitePreview(asset, root)`; a chosen path missing from the
   server's `source_paths` falls back to the server's first path for that strategy;
3. records per row: started, unavailable (strategy absent from the options, for example its flag
   is off: "Loại này chưa dùng được trên Prova"), or failed (the API error text from
   `previewErrorText`).

It runs once per asset id (a ref guards re-renders and the asset query's polling). A 404 from
`preview-options` (previews off) marks every row unavailable. If the seller leaves before `PASSED`,
nothing is created; the edit page works as today.

### 3.3 Review and publish at the end of the form

> **Superseded 06–07/12/2026 (owner):** no review section and nothing to watch. Turning the switch on
> opens a confirmation ("Tự công khai bản xem trước?"). Once the bundle passes, the form creates the
> chosen previews with `auto_publish: true` (retrying `preview-options` while it answers 422 right
> after PASSED; a reload in the same tab resumes from sessionStorage), and asset-worker publishes
> each one as soon as it is READY, even after the page is closed. Images are not offered in the form
> (they need the seller's own pick). Code: `useUploadPreviews.ts` (web), `PreviewJob.autoPublish` +
> migration 0023 (asset-service). The text below is the original design.

When the switch was on and the asset is listed (`sale_status === 'LISTED'`), the form's final
screen shows **"Xem lại bản xem trước"**: the per-row outcomes of 3.2 and, below them, the existing
`PreviewManager` for the asset (build progress, page review, image pick, site trial, Publish with
its confirmation dialog). A "Để sau" button hides the section; the previews stay unpublished on the
edit page. Rows marked unavailable or failed link to the edit page's preview section to retry.

### 3.4 Files

- `apps/web/lib/bundleHash.ts`: export `listBundle(file)` returning `{ path, size }[]` from the
  existing central-directory reader (names decoded as the hasher already does).
- `apps/web/lib/previewDetect.ts` (new): `detectPreviewRows(entries)` → rows of 3.1 with paths and
  the default pick.
- `apps/web/app/components/marketplace/UploadPreviewChoice.tsx` (new): the section of 3.1.
- `apps/web/app/components/marketplace/UploadPreviewReview.tsx` (new): the start logic of 3.2 as a
  hook (`useStartPreviews`) and the final section of 3.3.
- `apps/web/app/components/marketplace/UploadAssetView.tsx`: mount both, hold the choice state.
- Strings in Vietnamese and English through `t(lang, …)` like the rest of the form; the upload
  tour (`lib/tours.ts`) gains one step for the new section.

## 4. Errors and edge cases

- ZIP whose central directory the browser cannot read (corrupt, not a ZIP): the section says the
  bundle could not be read here and offers no rows; the seller can still use the edit page. Listing
  reads only the central directory, so it works at any upload size.
- A strategy switched off on the server, or the bundle failing its checks (`HOLD`, `FAILED`): no
  preview call; rows say why.
- Two tabs on the same asset, or a preview of that strategy already made on the edit page: one live
  preview per asset and strategy (`uq_asset_previews_live`), so the server answers 409
  (`ErrPreviewExists`); the row says a preview of that type already exists and the review section
  shows it.
- New version of an asset (the form's "Đăng phiên bản mới" mode): same behaviour; previews belong to
  the new version as today.

## 5. Testing

- Vitest: `detectPreviewRows` (each type, roots, ordering, pre-selection, nothing found);
  `UploadPreviewChoice` (switch, consent gating the site row, ZIP change); `useStartPreviews`
  (runs once on `PASSED`, unavailable strategies, fallback path, API error); the final section
  (shows `PreviewManager`, "Để sau").
- E2E on the local p3e2e stack with the smoke bundles (PPTX deck, React site), then on staging.
- UI built with the frontend-design and impeccable skills; screenshots light and dark, desktop and
  mobile width.

## 6. Out of scope

Creating previews when the tab is closed (server-side intent; option B of the design talk), new
preview types, any change to publish rules or limits.
