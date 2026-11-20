# AI Smart Job Posting: Design

Date: 21/11/2026 · Branch: `feature/ai-job-assist` (from `origin/main` 1dc12a3d) · ADR to write: ADR-059

## 1. Goal

Help a client with no hiring experience write a professional job:

1. A `?` button on each field explains it (free).
2. **Smart Assist** (50 Credits): AI reads what has been entered and suggests deliverables, target audience, effort (man-days), duration, deadline, skills and level, each with a reason.
3. **Job Import** (50 Credits): upload a document, AI maps it into the wizard fields and marks what it is unsure of.
4. A rule-based deadline warning (free).

AI only advises. Nothing goes into the form until the user ticks it. Nothing is charged until the user confirms the cost. The job is published only through the existing Publish button.

Out of scope: mobile (the Play build has no job posting), `.xls` (owner chose stdlib only), storing the uploaded file.

## 2. What already exists (do not rebuild)

| Already present | Where |
|---|---|
| Wizard fields: title, category, project_type, level, skills, NDA, description, deliverables (≤10), target_audience, effort_days, duration_days, deadline | `apps/web/app/components/client/ClientPostJobView.tsx` |
| Warning when duration < effort | same file, around line 2894 |
| Credit flow: quote → confirm → hold → `ai.generate.requested` → ai-service → `ai.generate.completed` → commit/release; idempotency key; refund after 3 minutes | ADR-048 §6, `services/billing-service`, `services/ai-service/app/assist/` |
| Credit confirm dialog | `apps/web/app/components/billing/AiConfirmDialog.tsx` |
| Billing reads `ai_actions` from the DB (no hardcoded codes in Go) | `billing.ai_actions` |
| Gateway can expose individual ai-service routes with auth and a per-account rate limit | `services/api-gateway/internal/proxy/proxy.go` |
| PDF reader on the web | `pdfjs-dist` 4.10.38 |

## 3. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Extract text **on ai-service with stdlib** (`zipfile` + `xml.etree`) for .docx/.xlsx, decode for .txt/.csv; PDF is read in the browser with `pdfjs-dist` | No new dependency. Python zipfile is more robust than a hand-written zip reader in TS |
| D2 | `.xls` is not supported: show "Hãy lưu lại thành .xlsx rồi tải lên" | Owner chose not to add `xlrd` |
| D3 | Two new actions `job_smart_assist` and `job_import`, flat 50 Credits (`short_cost = long_cost = 50`, `long_threshold_chars = max_input_chars = 8000`) | Owner chose this. Admin can change the price via the existing admin screen |
| D4 | One Smart Assist run suggests every field at once, instead of paying per field | One confirmation, one cost, less clutter |
| D5 | AI output is **JSON** that follows a fixed schema, stored as a string in `ai_generations.output` (TEXT); the billing schema does not change | Reuses the whole credit/refund pipeline |
| D6 | Invalid JSON or a schema mismatch from the AI → ai-service returns `ok:false, error_code:"invalid_output"` → billing refunds | The user does not pay for unusable output |
| D7 | The file is not stored. The extract route only reads bytes in memory and returns text | Data minimisation. The file may contain confidential information |
| D8 | Input over 8,000 characters is cut at 8,000 and the user is told it was cut (`truncated: true`) | Keeps the existing `max_input_chars` |
| D9 | Suggestions are **unticked by default**. Applying one never overwrites a field the user has already filled unless they choose "Thay thế" | AI does not decide for the user |
| D10 | Import fills the wizard but **does not save and does not publish**. The user goes through the steps and presses Publish/Save draft as usual | "Chỉ khi người dùng xác nhận mới được đăng" |
| D11 | **Evidence-only fields** in Job Import: `budget_min_vnd`, `budget_max_vnd`, `level`, `project_type`. Only `found` (stated in the document) or `unclear` (the document mentions them but is contradictory or vague) are allowed; `inferred` is forbidden. Not mentioned → `value: null`, `status: "unclear"`, field name added to `missing`. Enforced twice: by the prompt **and** by ai-service post-processing (`enforce_evidence()`): any `inferred` value on these 4 fields is replaced by `null`/`unclear` and added to `missing`; the run does not fail. Smart Assist never suggests budget or project_type; it may suggest `level` as an unticked suggestion with a reason, because it reasons from what the user typed and labels it "AI suy đoán" | Owner: never invent budget, level or collaboration type without evidence |
| D12 | **Pre-ticked ≠ applied.** In import mode `found` items start ticked, but ticking only selects them. The form is unchanged until the user presses "Áp dụng mục đã chọn". A field that already has a value is never overwritten without an explicit per-field "Thay thế" choice (default "Giữ nguyên"); closing the panel applies nothing | Owner: no silent apply, no silent overwrite |
| D13 | **One charge, at most one refund, per generation**, see §6.1 | Owner: idempotent across retries, concurrency, timeouts and refunds |

## 4. Components

### 4.1 Field help (web, free)

- `apps/web/lib/jobFieldHelp.ts`: `Record<FieldKey, {vi: Help, en: Help}>`, where `Help = {what, why, how, example}`. FieldKey: `title, category, description, level, projectType, skills, nda, deliverables, targetAudience, effortDays, durationDays, deadline, budget`.
- Content to write well, including:
  - `effortDays` distinguishes **work days** (8 actual working hours) from **calendar days** (duration).
  - `durationDays` is the total number of calendar days from start to finish.
  - `deadline` is the final delivery date.
- `apps/web/app/components/client/FieldHelp.tsx`: a `?` button (`aria-label`, `aria-expanded`) that opens a popover with the 4 parts. Escape closes it and focus returns to the button. A field AI can suggest (deliverables, targetAudience, effortDays, durationDays, deadline, skills, level) has a link "Để AI gợi ý (50 Credit)" that opens Smart Assist (§4.3).
- `ClientPostJobView.tsx` only places `<FieldHelp field=… />` next to each label.

### 4.2 Schema of the AI output (shared by both actions)

```jsonc
{
  "title":           {"value": "…", "status": "found|inferred|unclear", "reason": "…"},   // import only
  "category":        {"value": "design|programming|blockchain|writing|marketing|music", "status", "reason"}, // import only
  "project_type":    {"value": "one_time|long_term", "status", "reason"},                   // import only
  "description":     {"value": "…", "status", "reason"},                                  // import only
  "budget_min_vnd":  {"value": 0, "status", "reason"},                                    // import only, may be null
  "budget_max_vnd":  {"value": 0, "status", "reason"},                                    // import only, may be null
  "nda_required":    {"value": true, "status", "reason"},                                 // import only
  "level":           {"value": "beginner|intermediate|expert", "status", "reason"},
  "skills":          {"value": ["…"], "status", "reason"},
  "deliverables":    [{"name": "…", "explanation": "…", "expected_result": "…", "status"}],
  "target_audience": {"value": "…", "status", "reason"},
  "effort_days":     {"value": 10, "status", "reason"},
  "duration_days":   {"value": 21, "status", "reason"},
  "missing":         ["…"]   // what the user still needs to add
}
```

- `status` (import): `found` = stated in the document, `inferred` = AI deduced it from context, `unclear` = the document is contradictory or vague, needs confirmation. For Smart Assist every value is `inferred`.
- ai-service calls OpenAI with `response_format: json_schema` (strict). After receiving the output it validates with pydantic (already installed) and checks enums, `1 ≤ effort_days ≤ 365`, `1 ≤ duration_days ≤ 365`, `deliverables ≤ 10`, name ≤ 200 characters. Anything wrong → `invalid_output` (D6). Enums match `job-service/internal/usecase/validate.go` (`projectTypes`, `levels`, categories); `deadline` must fall in (today, today+365] (VN date).
- The web validates once more with a hand-written type guard (no zod; not installed) before showing it.

### 4.3 Smart Assist (web)

- A button "Trợ lý AI" in the wizard's existing AI column (right side, step 2). It needs a title and a description of ≥ 30 characters, otherwise it is disabled and tells the user what is missing.
- Input sent: `JSON.stringify` of the current fields `{title, category, project_type, level, skills, description, deliverables, target_audience, effort_days, duration_days}` (no NDA content, no file).
- Confirm with `AiConfirmDialog`, which gets one small change: a `text` prop for the input plus an optional `label` prop for the button, while the cost logic stays the same.
- On success → `JobAiSuggestions` panel (new component, `apps/web/app/components/client/JobAiSuggestions.tsx`):
  - Each item: checkbox (unticked), editable value, reason in small text, and a status badge (import).
  - Deliverables: each item shows `explanation` and `expected_result`. The user can tick/untick, edit the name, and still add their own items through the existing input.
  - "Áp dụng mục đã chọn" applies only the ticked items. A field that already has a value shows "Thay thế / Giữ nguyên" (D9). Deliverables are **merged** (duplicates by name skipped, ≤10).
  - Applying `duration_days` sets `deadline = today (VN) + duration` if the user has not chosen a deadline themselves (the existing `deadlineTouched` logic).
- After the run: show the remaining balance (refetch `GET /billing/me`, which the dialog already uses).

### 4.4 Job Import

**ai-service: `POST /ai/job-import/extract`** (multipart, field `file`)
- New module `services/ai-service/app/jobimport/extract.py` + router in `main.py`.
- Limits: file ≤ 4 MB (the gateway already caps bodies at Fiber's default 4 MiB, `main.go:23`; no new gateway limit), ≤ 2,000 zip entries, total uncompressed size ≤ 20 MB (checked through `ZipInfo.file_size` before reading and counted again while reading).
- Detect the type from the **real bytes**: `PK\x03\x04` + `[Content_Types].xml` containing `wordprocessingml` → docx, `spreadsheetml` → xlsx; `\xD0\xCF\x11\xE0` (OLE, .xls/.doc) → `415 UNSUPPORTED_FORMAT` with the "save as .xlsx/.docx" message; valid UTF-8 (BOM allowed) or decodable as cp1258 → txt/csv; anything else → 415. Do not trust `Content-Type` or the extension.
- docx: `word/document.xml`, take `w:t` per `w:p`, rows of `w:tbl` joined with ` | `.
- xlsx: `xl/sharedStrings.xml` + `xl/worksheets/sheet*.xml`, each row `A | B | C`, header `## <sheet name>` from `xl/workbook.xml`.
- `xml.etree` with an XML-bomb guard: reject the file if it contains `<!DOCTYPE` or `<!ENTITY` (OOXML never has a DTD).
- Response (standard envelope): `{text, chars, truncated, format}`, `text` ≤ 8,000 code points after normalising whitespace. Empty text → `422 EMPTY_DOCUMENT`.
- Never logs the content or the file name.

**api-gateway:** `api.Post("/ai/job-import/extract", cfg.RequireAuth, perAccountLimit(10/min), ai)`

**Web:**
- "Tạo job từ tài liệu" button at the top of step 1 (new job only, not when editing), plus "Tải mẫu Word / Excel" links → `apps/web/public/templates/prova-job-template.docx` and `.xlsx` (static files, built once with a script in the scratchpad and committed; the script is not committed).
- `JobImportDialog.tsx`:
  1. Pick a file (`accept=".docx,.xlsx,.txt,.csv,.pdf"`).
  2. PDF → read text in the browser with `pdfjs-dist` (lazy import); other types → call extract.
  3. Show "Đọc được N ký tự" (+ "Tài liệu dài, AI chỉ đọc 8.000 ký tự đầu" if truncated) with an excerpt for checking.
  4. `AiConfirmDialog` action `job_import`, input = text. Cancel → nothing is charged.
  5. Success → close the dialog and open `JobAiSuggestions` in import mode: all fields with a badge "Từ tài liệu" (found) / "AI suy đoán" (inferred) / "Cần xác nhận" (unclear); `missing` shown as a checklist. In import mode, found items are ticked by default and inferred/unclear ones are unticked. The user can still edit/untick everything.
  6. Apply → fill the wizard (draft in the current state, nothing saved), then go to the first step that has a missing or `unclear` field.

### 4.5 Deadline warning (web, rule-based)

Extends the existing warning near line 2894 with a pure function `deadlineWarnings({effortDays, durationDays, deadline, today})` in `apps/web/lib/jobDeadline.ts`:
- Deadline ≤ today or > today+365 → error shown early (the server already returns `VALIDATION_ERROR`, `validate.go:296`).
- `deadline − today < effortDays` → "Hạn chót ngắn hơn số ngày công: freelancer khó kịp".
- `durationDays < effortDays` → keeps the existing message.

This is a warning only and does not block Publish.

## 5. Changes per service

| Service | Change |
|---|---|
| billing-service | Migration `0007_job_ai_actions` up/down: INSERT 2 actions (D3); down deletes them only when no generation references them |
| ai-service | `assist/prompts.py`: 2 prompts (Vietnamese/English, with the schema rules, "không bịa số liệu không có trong tài liệu" (don't invent figures that aren't in the document) for import); `assist/generator.py`: JSON actions use `response_format` + validation (`assist/schema.py`, pydantic); `consumer.py` maps `invalid_output`; new `jobimport/extract.py` + router |
| api-gateway | 1 route (Fiber default 4 MiB body limit already applies) |
| web | `FieldHelp`, `jobFieldHelp.ts`, `JobAiSuggestions`, `JobImportDialog`, `jobDeadline.ts`, small change in `AiConfirmDialog`, `AiActionCode` gets 2 new codes, 2 template files |
| docs | ADR-059, `services/job-service/HANDOVER.md` (map section), ADR-048 §8 references ADR-059, the CLAUDE.md line + copied to AGENTS.md |

job-service does not change: import does not save anything.

## 6. Errors

| Case | Handling |
|---|---|
| Not enough Credit | `402 INSUFFICIENT_CREDITS` → dialog shows a link to the plans page (already exists) |
| AI times out/fails/returns invalid JSON | Generation `failed` → automatic refund (already exists); web shows "AI chưa trả được kết quả, Credit đã được hoàn" |
| Unsupported / corrupt / oversized file | 413/415/422 with a clear message; nothing is charged because there is no generation yet |
| User closes the tab while running | Credit already held; result is kept on the server; if it fails, it is refunded. No resume after reload (YAGNI) |
| Price changed between quote and confirm | `409 COST_CHANGED` → confirm again (already exists) |

### 6.1 Credit idempotency (D13)

The new actions reuse the ADR-048 mechanism unchanged. These are the guarantees and where each one lives:

| Situation | Guarantee | Enforced by |
|---|---|---|
| Web retries a lost `POST /billing/ai/generations` | Same generation returned, no second hold | One `Idempotency-Key` per confirm click (`newIdempotencyKey()` in `AiConfirmDialog`, reused by `useGenerate` retries); `UNIQUE (account_id, idempotency_key)` + same `input_hash` → old generation |
| Same key, different input | Rejected | `409 IDEMPOTENCY_CONFLICT` |
| Two concurrent requests, same key | One generation, one hold | Unique constraint; the loser gets the existing row |
| Two concurrent runs, different keys, balance for one | At most one succeeds | `UPDATE … SET balance = balance - cost WHERE balance >= cost` + `CHECK (balance >= 0)` → `402` for the other |
| RabbitMQ redelivers `ai.generate.requested`, ai-service answers twice | Settled once | `UPDATE ai_generations … WHERE id = $1 AND status = 'pending'`, ledger only if 1 row changed (`repository/generations.go:82`) |
| Timeout: sweep fails the run, a late result arrives | Refunded once, late result ignored | Sweep uses `FOR NO KEY UPDATE SKIP LOCKED` + the same `status = 'pending'` guard |
| Any path writes a second `commit`/`release` | DB rejects it | `uq_credit_tx_generation (generation_id, kind)` |
| `invalid_output` (D6) | Treated as `failed` → exactly one `release` | Same completion path as any failure |
| Extract route | Free, never touches billing | No generation is created before the confirm click |

The web polls the generation by id, so a reload or a second tab never starts a new charge. A new charge needs a new confirm click, which gets a new key.

## 7. Tests

- **pytest** (`ai-service`): extract docx/xlsx/txt/csv (small fixtures built in the test with `zipfile`), OLE → 415, renamed fake extension → detected by bytes, zip bomb (large `file_size`) → 413, DOCTYPE → rejected, truncation 8,000; generator JSON mode with a fake OpenAI client: valid → ok, invalid JSON → `invalid_output`, wrong enum → `invalid_output`, no retry for invalid output.
- **pytest (D11)**: `enforce_evidence()` turns `inferred` budget/level/project_type into `null`/`unclear` + `missing`; `found` passes through; Smart Assist output with budget/project_type → stripped.
- **Go (D13)**, on `job_import` at cost 50: same key retried → one hold; same key in 10 goroutines → one generation, one `hold` row; duplicate `ai.generate.completed` → one `commit`; sweep failure then late success → one `release`, status stays `failed`; `invalid_output` → one `release`, balance back to the start.
- **Go**: `migrate_integration_test` checks 2 new actions cost 50; billing quote test `job_import` = 50; gateway route test (no token → 401, rate limit).
- **Vitest**: `deadlineWarnings`; `FieldHelp` (open/close/Escape/aria); `JobAiSuggestions` (nothing applied before ticking; D12: pre-ticked import items do not change the form until Apply, closing applies nothing, a filled field keeps its value unless "Thay thế" is chosen; D11 badges: null evidence fields show "Cần xác nhận", "Thay thế/Giữ nguyên", deliverables merge ≤10, type guard rejects bad output); `JobImportDialog` (Cancel does not call generation, .xls error message).
- **Playwright**: import a .docx → confirm → review panel → apply → wizard filled, job still a draft (OpenAI faked through the e2e stack the way existing billing E2E does, or mocked at the generation endpoint if the stack has no fake).

## 8. Proposed phases (for the plan; owner approves after each phase)

1. Backend: billing migration + ai-service schema/prompts/JSON generator + extract route + gateway route, with tests.
2. Web: FieldHelp + help content + deadline warning.
3. Web: Smart Assist + JobAiSuggestions.
4. Web: Job Import + templates + Playwright.
5. Docs: ADR-059, HANDOVER, CLAUDE.md/AGENTS.md, graphify update.
