# ADR-059: AI Smart Job Posting: field help, per-field AI suggestions and Job Import

- **Status:** Proposed (21/11/2026, awaiting owner review)
- **Context:** spec `docs/superpowers/specs/2026-11-21-ai-smart-job-posting-design.md`, plan `docs/superpowers/plans/2026-11-21-ai-smart-job-posting.md`, branch `feature/ai-job-assist`. Related: ADR-048 (AI Credits), ADR-013 (work days and budget), ADR-008 (job posting).

## Context

Clients with no hiring experience struggle with the job wizard: they don't know what deliverables, target audience, work days, duration or deadline mean, or how to fill them. Many already have a brief as a Word or Excel file. The owner wants AI to advise, not decide, and wants Credits taken only after the user confirms. The wizard already had every needed field. ADR-048 already had a full Credit flow (quote → confirm → hold → ai-service → commit/release), but its actions only rewrote text.

## Decision

### D1. A free "?" on every field

`apps/web/lib/jobFieldHelp.ts` holds Vietnamese and English text for 13 fields (what it is / why it's needed / how to fill it / example). `FieldHelp.tsx` is a non-modal popover: Escape or a click outside closes it and focus returns to the button. The existing `HelpTip` is not reused because it is a CSS tooltip with `pointer-events-none` and can't hold rich content. The "?" is help only; AI lives in the buttons of D8.

### D2. Two new JSON actions on the ADR-048 pipeline

`job_smart_assist` and `job_import`, each a flat 50 Credits (migration `billing-service/0007`, editable on the existing admin screen). Billing doesn't change: the output is a JSON string in `ai_generations.output`. ai-service (`app/assist/schema.py`) sends OpenAI `response_format: json_schema` (strict). The schema sent drops length and range keywords, which strict mode doesn't fully support. pydantic then checks enums and `1 ≤ days ≤ 365`, and trims text and lists to job-service limits (title 120, description 5000, audience 300, skills 15×50, deliverables 10×200), so a paid run isn't rejected over an 11th item. JSON that doesn't fit → `invalid_output` → billing refunds, with no retry.

### D3. Import never invents budget, level or project type

`budget_min_vnd`, `budget_max_vnd`, `level` and `project_type` may only be `found` (stated in the document) or `unclear`. If OpenAI returns `inferred` or `null`, `enforce_evidence()` sets the value to `null` + `unclear` and adds it to `missing`. The run doesn't fail. The prompt says the same thing, but the code is what guarantees it. Smart Assist doesn't suggest a budget or project type (the keys are dropped), and every status is forced to `inferred`.

### D4. Ticking only selects; the form changes on "Apply"

`JobAiSuggestions` is an inline panel above the wizard, not a modal. Assist: everything starts unticked. Import: `found` items start ticked, but nothing reaches the form until "Áp dụng N mục đã chọn" is clicked, and closing the panel applies nothing. A field the user has already filled shows "Giữ nguyên / Thay thế", with Giữ nguyên selected by default. A suggestion equal to the current value shows neither. Deliverables and skills merge (no duplicates, capped at 10 and 15). Wizard defaults (level intermediate, one-time, 7 days) are not treated as the user's own values. All of this is in the pure `apps/web/lib/jobAi.ts` (`applyPicks`).

### D5. Reading the file is free, stdlib only, nothing stored

`POST /api/v1/ai/job-import/extract` (ai-service `app/jobimport/`; gateway requires a token, 10/min per account; Fiber's default 4 MiB body limit applies). It reads .docx/.xlsx with `zipfile` + `xml.etree` and .txt/.csv as UTF-8 (falling back to Windows-1258, normalised to NFC). The type is detected from the bytes, not the name or Content-Type. Limits: 4,000,000 bytes, 2,000 zip entries, 20 MB actually unzipped, XML with a DTD/ENTITY refused, text capped at 8,000 characters (`truncated`). `.xls`/`.doc` (OLE) → 415 with a "save as .xlsx/.docx" message, since the owner chose not to add `xlrd`. PDF is read in the browser with the `pdfjs-dist` already used for NDAs. No file names or content are logged. No new dependency: `python-multipart` is already a required dependency of the pinned fastapi 0.111.

### D6. Import doesn't save or publish

Apply only fills the wizard, then moves to the first step that has something to confirm (`firstStepToReview`). The client still goes through the steps and clicks Save draft / Publish as before. job-service doesn't change.

### D8. AI suggests one field at a time (owner, 21/11/2026)

The whole-form Smart Assist (one 50-Credit run filling many fields) is turned off (`enabled = FALSE`, migration `billing-service/0008`; the code stays). Instead, an "AI gợi ý" button beside the label of two fields, each its own action at 15 Credits, with the usual confirm dialog and the same review panel (D4):

- `job_suggest_skills` → `skills` + `level` (needs a title of 10+ characters).
- `job_suggest_deliverables` → `deliverables` + `missing` (needs a title and a 30+ character description).

Both send the form as JSON, force every status to `inferred` and never suggest a budget or project type. The "Tạo job từ tài liệu" row shows on Step 1 of a new job only, so a later step can't overwrite filled fields by a stray upload. The upload button shows no price; the cost is on the "Phân tích bằng AI" confirm button, and a progress bar runs beside it while the run is pending.

### D9. A confirmed run survives a reload or lost connection

The run keeps going on the server, so the page must find it again instead of letting the user pay twice. On confirm, `AiOptimizeButton` (with `resumeKey`) stores `{generation id, cost, time}` in `localStorage` under `prova.ai.run.<account>.<key>`; keys are `job_import:new` and `job_suggest_*:<job id|new>`, so a result never lands in another job. On mount it polls that id: pending → the bar comes back with "Lượt bạn xác nhận lúc HH:MM vẫn đang chạy" and the upload is locked; succeeded → the review panel opens (no need to re-upload, the output has everything); failed or swept → "Đã hoàn N Credit". The entry is cleared when the run ends, on 404, or after 24 h. While offline, polling pauses (TanStack) and the bar says it will update once back online. Per browser only: another device does not see the run (a "my pending runs" endpoint would be needed).

### D7. One charge, at most one refund

Nothing new to build: an idempotency key per confirm click, `UNIQUE (account_id, idempotency_key)`, `balance >= cost` in the same `UPDATE`, completion only `WHERE status = 'pending'`, and `uq_credit_tx_generation (generation_id, kind)`. Tests for the new actions cover: same-key retry, 10 concurrent requests with the same key, duplicate `completed` events, `invalid_output` delivered twice, and a sweep followed by a late result (`job_ai_actions_integration_test.go`, `e2e_billing.py` 4i–4k).

## Consequences

- The Free plan (50 Credits/month) covers one import, or three per-field suggestions, per month. Prices can be changed in admin.
- "Tạo job từ tài liệu" only appears on Step 1 of a new job; the per-field buttons also work in edit mode.
- Each AI run sends the user's form or document text to OpenAI, without their name or contact details, as ADR-048 already does.
- Templates `apps/web/public/templates/prova-job-template.{docx,xlsx}` contain guidance only, no sample values, so an unfilled template can't be read as real data.

## Verification (21/11/2026)

- pytest ai-service `app/assist` + `app/jobimport`: 42 passed. Go billing: all packages pass (usecase 81.2%), gateway passes. E2E `e2e_billing.py` 42/42. Web vitest 2,040+ passed, typecheck, lint, `next build` clean.
- Per-field actions (D8): pytest 46 passed, billing migrate/quote tests pass, web vitest 2,045 passed.
- UAT in Chromium (`apps/web/e2e/uat_web_job_ai.cjs`, p3e2e stack): 24/24.
- Real OpenAI (21/11/2026, `gpt-5-mini`, new key): both actions return JSON that passes the strict schema. Import of a free-text brief: title, deliverables, audience and duration filled; budget, level and project type `null` + `unclear` with a reason (D3 held without `enforce_evidence` having to correct anything). The first dev key had expired (401) and the run was refunded correctly.

## Addendum (07/12/2026): the asset upload form uses the same pipeline

The seller picks the asset .zip at the top of step 1 of the upload form; the browser builds a digest of it (file tree, root-most README, trimmed manifests; at most 8,000 characters; only whitelisted file names are opened, each at most 256 KB inflated, so `.env`, keys and source never leave the browser) and a paid `asset_draft_fill` run (50 Credits, billing migration 0010) maps it to the form. The run is the same as the job import here: `AiConfirmDialog` confirms the cost, keeps one Idempotency-Key through a lost connection, resumes after a reload and shows the refund on failure (D7, D9). The result opens a review like D4: nothing is filled until "Điền vào form", a filled field changes only on Replace. License and price are applied only when the bundle stated them (`found`, as `enforce_evidence` already forces); the baseline `reference_price_vnd` is shown as a hint, never applied. When no seeded category fits, ai-service returns `category.value = "other"` with `new_name` (at most 40 characters), saved as `other` plus a tag, the way a typed category already is; no category is created in the database. MCP drafts ignore `new_name`. Spec: `docs/superpowers/specs/2026-12-07-asset-ai-fill-design.md`.
