# AI Smart Job Posting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended; owner allowed subagents for this plan on 21/11) or superpowers:executing-plans. Either way, stop for owner approval after each phase. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Field help, a 50-Credit Smart Assist and a 50-Credit Job Import for the job wizard, where AI only suggests and the user applies.

**Architecture:** Two new `billing.ai_actions` rows reuse the ADR-048 hold → `ai.generate.requested` → ai-service → `ai.generate.completed` → commit/release pipeline unchanged. ai-service returns JSON (validated with pydantic) instead of prose for the two new actions. A new, free, stdlib-only `POST /api/v1/ai/job-import/extract` turns .docx/.xlsx/.txt/.csv into text (PDF is read in the browser with the installed `pdfjs-dist`). The web gets a help popover, a suggestions panel and an import dialog. job-service does not change.

**Tech Stack:** Go 1.26 + Fiber v2 (billing, gateway) · Python 3.11 + FastAPI + pydantic 2.8 + openai SDK (ai-service) · Next.js 14 + TanStack Query + Vitest (web).

**Spec:** `docs/superpowers/specs/2026-11-21-ai-smart-job-posting-design.md` (D1–D13, §6.1)

## Global Constraints

- No new dependency anywhere (stdlib `zipfile`/`xml.etree` for Office files, `pdfjs-dist` 4.10.38 already in web, no zod).
- Action codes: `job_smart_assist`, `job_import`; `short_cost = long_cost = 50`, `long_threshold_chars = max_input_chars = 8000`.
- Extract limits: file ≤ 4,000,000 bytes, ≤ 2,000 zip entries, ≤ 20,000,000 bytes uncompressed, text ≤ 8,000 code points; `.xls`/`.doc` (OLE `D0 CF 11 E0`) → 415 `UNSUPPORTED_FORMAT`.
- Enums: category `design|programming|blockchain|writing|marketing|music`, level `beginner|intermediate|expert`, project_type `one_time|long_term`; `1 ≤ effort_days, duration_days ≤ 365`; deliverables ≤ 10, each name ≤ 200 chars.
- Status values: `found | inferred | unclear`. Evidence-only fields (D11): `budget_min_vnd`, `budget_max_vnd`, `level`, `project_type` (import), never `inferred`.
- New error code: `invalid_output` (billing treats it as any failure → one `release`).
- Response envelope `{success, data, error, meta}`; never log user text, file names or AI output.
- Go errors wrapped `fmt.Errorf("pkg.Func: %w", err)`; test names `TestUsecaseName_Scenario_ExpectedResult`.
- Go tests run inside docker (AppControl blocks `go test` on the host); Python writes files with `newline=''`.
- Do not change the billing schema beyond seeding rows; do not touch job-service.
- Commits: Conventional Commits with service scope, ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push without owner approval.

## Review Focus

1. **A user's own value vs a found import value**: an imported `found` title must not replace a title the user already typed unless "Thay thế" is chosen. Test in Task 6 (`keeps a filled field unless Replace is chosen`).
2. **An AI JSON that parses but is semantically empty** (all values null, no deliverables): the panel shows "AI không tìm thấy đề xuất nào" and nothing to apply, and the Credit is still spent because the run succeeded. Test in Task 6 (`empty suggestions show the empty state`).
3. **A Vietnamese .txt saved as Windows-1258 / UTF-8 with BOM**: it must decode, not 422. Test in Task 3 (`test_extract_txt_bom_and_cp1258`).
4. **An xlsx with an inline string (`t="inlineStr"`) or a number cell**: the text must still appear. Test in Task 3 (`test_extract_xlsx_inline_and_numbers`).
5. **Double-click on "Dùng 50 Credit"**: one request, one hold. `AiConfirmDialog` already disables the button while `generate.isPending`; Task 5 adds `confirm button disabled while sending` to pin it for the new label prop.

---

## Phase 1: Backend (stop for owner approval after Task 4)

### Task 1: Seed the two actions in billing + idempotency tests

**Files:**
- Create: `services/billing-service/migrations/0007_job_ai_actions.up.sql`, `0007_job_ai_actions.down.sql`
- Modify: `services/billing-service/internal/repository/migrate_integration_test.go:82` (code list)
- Test: `services/billing-service/internal/usecase/job_ai_actions_integration_test.go`

**Interfaces:**
- Produces: rows `job_smart_assist`, `job_import` in `billing.ai_actions` (read by `GET /billing/plans` → web `usePlans().ai_actions`).

- [ ] **Step 1: Write failing tests** in `job_ai_actions_integration_test.go` (reuse helpers from `credit_integration_test.go`: the env setup, `GenerateInput`, and the completion helper it uses for `ai.generate.completed`):
  - `TestCreditUsecase_JobImportQuote_Costs50`: `Quote(acct, "job_import", 8000)` → cost 50; `8001` → `ErrInputTooLong`; same for `job_smart_assist` at 1 char → 50.
  - `TestCreditUsecase_JobImportSameKeyRetried_OneHold`: two `Generate` with the same key and input → same generation id; ledger has 1 `hold` row; balance 50 → 0 on a Free wallet.
  - `TestCreditUsecase_JobImportSameKeyConcurrent_OneGeneration`: 10 goroutines, same key → all return one id; `count(hold) = 1`.
  - `TestCreditUsecase_JobImportDuplicateCompleted_OneCommit`: complete ok twice → `count(commit) = 1`, `period_used = 50`.
  - `TestCreditUsecase_JobImportInvalidOutput_ReleasedOnce`: complete `{ok:false, error_code:"invalid_output"}` twice → status `failed`, `count(release) = 1`, balance back to 50.
  - `TestCreditUsecase_JobImportSweptThenLateSuccess_Ignored`: age generation past 3 min, run sweep, then complete ok → status stays `failed`, `count(release) = 1`, `count(commit) = 0`.
- [ ] **Step 2: Add `job_smart_assist`, `job_import` to the code list in `migrate_integration_test.go`** and assert their costs are 50/50.
- [ ] **Step 3: Run, expect FAIL** (unknown action):
  `docker compose run --rm billing-service-test go test ./internal/... -run 'JobImport|JobSmart|Migrate' -count=1` (use whatever test target the billing Makefile/compose already uses for integration tests).
- [ ] **Step 4: Write the migration.** Up: `INSERT INTO billing.ai_actions (code, short_cost, long_cost, long_threshold_chars, max_input_chars) VALUES ('job_smart_assist',50,50,8000,8000), ('job_import',50,50,8000,8000) ON CONFLICT (code) DO NOTHING;`. Down: `DELETE FROM billing.ai_actions a WHERE a.code IN (...) AND NOT EXISTS (SELECT 1 FROM billing.ai_generations g WHERE g.action = a.code);`.
- [ ] **Step 5: Run, expect PASS**, plus the whole billing suite (`go test ./... -race`).
- [ ] **Step 6: Commit** `feat(billing-service): seed job_smart_assist and job_import AI actions (50 Credits)`.

### Task 2: ai-service JSON actions (schema, evidence rule, prompts, generator)

**Files:**
- Create: `services/ai-service/app/assist/schema.py`
- Modify: `services/ai-service/app/assist/prompts.py`, `generator.py`, `consumer.py` (only if `PROMPTS` membership changes how actions are listed)
- Test: `services/ai-service/app/assist/tests/test_job_json.py`

**Interfaces:**
- Produces:
  - `JSON_ACTIONS: frozenset[str] = {"job_smart_assist", "job_import"}` in `schema.py`
  - `parse_output(action: str, raw: str) -> str`: validates, applies `enforce_evidence` (import) or `strip_assist` (assist), returns the canonical JSON string (`json.dumps(..., ensure_ascii=False)`); raises `GenerateError("invalid_output")`.
  - `enforce_evidence(data: dict) -> dict`, `strip_assist(data: dict) -> dict`.
  - `response_format(action: str) -> dict`: OpenAI `{"type":"json_schema","json_schema":{"name":action,"strict":True,"schema":…}}`, built from the pydantic models with `model_json_schema()`.
  - Output shape exactly as spec §4.2. `Field = {value, status, reason}`; `Deliverable = {name, explanation, expected_result, status}`; plus `missing: list[str]`.

- [ ] **Step 1: Write failing tests** (`test_job_json.py`, fake client like `test_assist.py`):
  - `test_import_valid_output_passes`: a full valid import JSON → `parse_output` returns JSON whose `title.value` is unchanged.
  - `test_import_inferred_budget_level_type_become_unclear`: `budget_min_vnd`, `budget_max_vnd`, `level`, `project_type` each `{"value":…, "status":"inferred"}` → each becomes `{"value": None, "status":"unclear"}` and all 4 names are in `missing` (no duplicates).
  - `test_import_found_evidence_fields_kept`: `level {"value":"expert","status":"found"}` is unchanged.
  - `test_assist_drops_budget_and_project_type`: assist output containing `budget_min_vnd`/`project_type` → keys absent after `parse_output`; `level` kept with status forced to `inferred`.
  - `test_invalid_json_is_invalid_output`, `test_bad_enum_is_invalid_output` (`category: "food"`), `test_effort_out_of_range_is_invalid_output` (366), `test_too_many_deliverables_is_invalid_output` (11): `pytest.raises(GenerateError)` with `.code == "invalid_output"`.
  - `test_generate_json_action_sends_response_format`: `generate("job_import", …)` passes `response_format` to `client.chat.completions.create`; `generate("job_brief_optimize", …)` does not.
  - `test_invalid_output_not_retried`: the fake client returns invalid JSON → exactly 1 call.
  - `test_handle_request_maps_invalid_output`: `consumer.handle_request` → `{"ok": False, "error_code": "invalid_output"}`.
- [ ] **Step 2: Run, expect FAIL**: `docker compose run --rm ai-service pytest app/assist/tests -q` (or the ai-service test target in the Makefile).
- [ ] **Step 3: Implement `schema.py`** (pydantic models with `Literal` enums and `conint(ge=1, le=365)`, `max_length=10` on deliverables, `max_length=200` on names; nullable `value` where §4.2 allows null) and the 4 functions above.
- [ ] **Step 4: Add the two prompts to `PROMPTS`.** Both: "Reply with JSON matching the schema only." Import adds: "status found only when the document states it; inferred when you deduce it from the document; unclear when the document is vague or contradictory. Never guess budget, level or project type: if the document does not state them use null with status unclear. Do not invent numbers, prices, deadlines or technologies. List what the client still has to add in missing." Assist adds: "Input is the client's form as JSON. Suggest deliverables (name, what it is, the expected result), target audience, effort_days (8-hour work days) and duration_days (calendar days, ≥ effort_days), skills and level, each with a short reason. Do not suggest a budget or project type." `LANGS` stays as is.
- [ ] **Step 5: Update `generate()`**: when `action in JSON_ACTIONS` pass `response_format=response_format(action)` and return `parse_output(action, out)`; `GenerateError("invalid_output")` is raised outside the retry loop (not transient).
- [ ] **Step 6: Run, expect PASS**, plus `ruff check app/assist` and the existing `test_assist.py`.
- [ ] **Step 7: Commit** `feat(ai-service): JSON job assist and import actions with evidence-only fields`.

### Task 3: ai-service text extraction route

**Files:**
- Create: `services/ai-service/app/jobimport/__init__.py`, `extract.py`, `router.py`, `tests/__init__.py`, `tests/test_extract.py`
- Modify: `services/ai-service/main.py:74` (mount router at `/api/v1/ai/job-import`)

**Interfaces:**
- Produces:
  - `extract_text(data: bytes) -> Extracted` in `extract.py`, `Extracted = dataclass(text: str, chars: int, truncated: bool, format: Literal["docx","xlsx","txt"])`.
  - `class ExtractError(Exception)` with `.status: int` (413/415/422) and `.code: str` (`FILE_TOO_LARGE`, `UNSUPPORTED_FORMAT`, `EMPTY_DOCUMENT`).
  - `POST /api/v1/ai/job-import/extract` (multipart field `file`) → envelope `data = {text, chars, truncated, format}`; errors → envelope with `error.code` and the status above. Use the envelope helper the other routers already use (search `request_id` in `app/` and reuse it; if each router builds its own, build it the same way inline).

- [ ] **Step 1: Write failing tests** (`test_extract.py`; build fixtures in memory with `zipfile.ZipFile(io.BytesIO(), "w")`, writing `[Content_Types].xml` plus the parts):
  - `test_extract_docx_paragraphs_and_table`: two `w:p` and a `w:tbl` with one row `A|B` → text contains `"Đoạn 1\nĐoạn 2"` and `"A | B"`, `format == "docx"`.
  - `test_extract_xlsx_shared_strings_rows`: sheet name `Job`, row 1 `Title | Logo` via sharedStrings → text starts with `"## Job\nTitle | Logo"`.
  - `test_extract_xlsx_inline_and_numbers` (Review Focus 4): `t="inlineStr"` cell and a numeric `<v>12</v>` cell both appear.
  - `test_extract_txt_bom_and_cp1258` (Review Focus 3): `"﻿Tiêu đề".encode()` and `"Tiêu đề".encode("cp1258")` both → `"Tiêu đề"`.
  - `test_extract_csv_as_txt`: `b"a,b\n1,2"` → `format == "txt"`, text unchanged.
  - `test_ole_is_unsupported`: `b"\xD0\xCF\x11\xE0" + b"\0"*100` → `ExtractError` 415 `UNSUPPORTED_FORMAT`.
  - `test_renamed_binary_is_unsupported`: PNG magic bytes → 415.
  - `test_zip_without_office_content_type_is_unsupported`: a zip with only `a.txt` → 415.
  - `test_zip_bomb_rejected`: one entry whose declared `file_size` > 20,000,000 → 413 `FILE_TOO_LARGE`; 2,001 entries → 413.
  - `test_doctype_rejected`: `document.xml` containing `<!DOCTYPE` → 415.
  - `test_file_over_4mb_rejected`: 4,000,001 bytes → 413.
  - `test_truncated_at_8000`: 9,000-char txt → `chars == 8000`, `truncated is True`.
  - `test_empty_document_422`: docx with no text → 422 `EMPTY_DOCUMENT`.
  - `test_route_returns_envelope` (FastAPI `TestClient`): posting a small docx → 200, `body["success"] is True`, `body["data"]["format"] == "docx"`; posting OLE → 415, `body["error"]["code"] == "UNSUPPORTED_FORMAT"`.
- [ ] **Step 2: Run, expect FAIL**: `pytest app/jobimport -q`.
- [ ] **Step 3: Implement `extract.py`.** Order: size → magic bytes (`PK\x03\x04` zip, `D0CF11E0` OLE) → for zip: entry count, sum of `ZipInfo.file_size`, read `[Content_Types].xml` and pick docx/xlsx by `wordprocessingml.document.main` / `spreadsheetml.sheet.main`; each XML part read with a running byte count, rejected on `<!DOCTYPE`/`<!ENTITY`, parsed with `xml.etree.ElementTree.fromstring`, using namespaces by `{uri}tag`. Non-zip, non-OLE: decode `utf-8-sig`, then `cp1258`; a decode containing NUL bytes → 415. Collapse runs of blank lines, strip, cut at 8,000 code points.
- [ ] **Step 4: Implement `router.py`**: `UploadFile`, read at most 4,000,001 bytes (`await file.read(4_000_001)`), call `extract_text`, map `ExtractError` to the envelope. No logging of names or content.
- [ ] **Step 5: Mount in `main.py`**: `app.include_router(job_import_router, prefix="/api/v1/ai/job-import", tags=["job-import"])`.
- [ ] **Step 6: Run, expect PASS**, plus `ruff check app/jobimport`.
- [ ] **Step 7: Commit** `feat(ai-service): stdlib text extraction for job import files`.

### Task 4: Gateway route + backend E2E

**Files:**
- Modify: `services/api-gateway/internal/proxy/proxy.go:215` (one line after `/pricing/job-budget`), the route comment block around `proxy.go:57`
- Test: `services/api-gateway/internal/proxy/proxy_test.go:375` (route table)
- Modify: `services/asset-service/test/e2e/e2e_billing.py` (append a job_import section)

**Interfaces:**
- Consumes: ai-service route from Task 3, actions from Task 1.
- Produces: `POST /api/v1/ai/job-import/extract` reachable from the web with a bearer token, 10/min per account.

- [ ] **Step 1: Add route-table rows** `{"POST", "/api/v1/ai/job-import/extract", true, 200, "ai"}` and `{..., false, 401, ""}`, and `{"GET", "/api/v1/ai/job-import/extract", true, 404 or 405 (whatever the table uses for unrouted ai paths), ""}`.
- [ ] **Step 2: Run, expect FAIL** (`go test ./internal/proxy/ -run TestRoutes -count=1` in docker; use the actual test function name around line 369).
- [ ] **Step 3: Add** `api.Post("/ai/job-import/extract", cfg.RequireAuth, perAccountLimit(10), ai) // ADR-059: free text extraction, 4 MiB Fiber body limit`.
- [ ] **Step 4: Run, expect PASS**, plus the whole gateway suite.
- [ ] **Step 5: Extend `e2e_billing.py`** with a `job_import` section using its existing helpers: quote = 50; generate with key K twice → same id; hand-publish `ai.generate.completed {ok:false, error_code:"invalid_output"}` twice → balance restored once (read `/billing/me` and `/billing/credits/transactions`: exactly one `release` for that generation).
- [ ] **Step 6: Run the p3e2e stack E2E** the way the script header says (stack up with billing on :28089) → all checks pass, including the existing ones.
- [ ] **Step 7: Commit** `feat(api-gateway): route job import text extraction to ai-service` and `test(billing-service): job_import credit idempotency E2E`.

**→ STOP. Report Phase 1 to the owner (tests run, outputs) and wait for approval.**

---

## Phase 2: Field help and deadline warning (stop for approval after Task 5)

### Task 5: `FieldHelp`, help content, deadline warnings, `AiConfirmDialog` label

**Files:**
- Create: `apps/web/lib/jobFieldHelp.ts`, `apps/web/lib/jobDeadline.ts`, `apps/web/lib/jobDeadline.test.ts`, `apps/web/app/components/client/FieldHelp.tsx`, `FieldHelp.test.tsx`
- Modify: `apps/web/app/components/client/ClientPostJobView.tsx` (labels only + the warning block at about line 2894), `apps/web/app/components/billing/AiConfirmDialog.tsx` (optional `label?: string` prop on the trigger button), `apps/web/lib/billing.ts:15` (`AiActionCode` += `'job_smart_assist' | 'job_import'`)

**Interfaces:**
- Produces:
  - `type HelpField = 'title'|'category'|'description'|'level'|'projectType'|'skills'|'nda'|'deliverables'|'targetAudience'|'effortDays'|'durationDays'|'deadline'|'budget'`
  - `JOB_FIELD_HELP: Record<HelpField, Record<'VN'|'EN', {what: string; why: string; how: string; example: string}>>`
  - `AI_SUGGESTABLE: ReadonlySet<HelpField>` = deliverables, targetAudience, effortDays, durationDays, deadline, skills, level
  - `<FieldHelp field={HelpField} lang={Lang} onAskAi?={() => void} />` (the AI link renders only if `onAskAi` is passed and the field is in `AI_SUGGESTABLE`; text "Để AI gợi ý (50 Credit)", where the cost comes from `usePlans()` for `job_smart_assist`, not hardcoded)
  - `deadlineWarnings(i: {effortDays?: number; durationDays?: number; deadline: string; today: string}): ('past_or_today'|'too_far'|'shorter_than_effort'|'duration_below_effort')[]`

- [ ] **Step 1: Write failing tests.** `jobDeadline.test.ts`: deadline = today → `['past_or_today']`; today+366 → `['too_far']`; effort 10, deadline today+5 → contains `'shorter_than_effort'`; duration 3 < effort 5 → contains `'duration_below_effort'`; effort 5, duration 10, deadline today+10 → `[]`. `FieldHelp.test.tsx`: the button has `aria-label` containing the field name and `aria-expanded=false`; click → the 4 parts visible; Escape → closed and focus back on the button; no `onAskAi` → no AI link; `effortDays` help text mentions "8 giờ" and differs from the `durationDays` text (work days vs calendar days). `AiConfirmDialog` test: `label` renders on the button; **`confirm button disabled while sending`** (Review Focus 5).
- [ ] **Step 2: Run, expect FAIL**: `pnpm --filter web vitest run lib/jobDeadline FieldHelp AiConfirmDialog`.
- [ ] **Step 3: Write `jobFieldHelp.ts`**: Vietnamese and English copy for all 13 fields (spec §4.1; effort = 8-hour work days, duration = calendar days, deadline = final handover date; NDA explains public/anonymous/nda as in the wizard). Write `jobDeadline.ts` using the existing `vnToday`/`addDays` helpers already imported in `ClientPostJobView.tsx`.
- [ ] **Step 4: Write `FieldHelp.tsx`** using the popover/dialog pattern already in `project-ui` (no new library); place `<FieldHelp>` next to each of the 13 labels in `ClientPostJobView.tsx`; replace the single warning at about line 2894 with a list mapped from `deadlineWarnings` (keep the existing message for `duration_below_effort`). `onAskAi` is left unset in this phase.
- [ ] **Step 5: Run, expect PASS**, plus `pnpm --filter web vitest run` (whole suite), `pnpm --filter web lint`, `pnpm --filter web tsc --noEmit` (or the web typecheck script).
- [ ] **Step 6: Browser check** with Playwright MCP on local web (Privy login with a real email; seed with `make seed-deliveries`): open Post Job, open 3 popovers, Escape works, warnings appear for a short deadline. Screenshot to scratchpad.
- [ ] **Step 7: Commit** `feat(web): field help and deadline warnings in the job wizard`.

**→ STOP. Report Phase 2 and wait for approval.**

---

## Phase 3: Smart Assist (stop for approval after Task 6)

### Task 6: `JobAiSuggestions` panel + Smart Assist trigger

**Files:**
- Create: `apps/web/lib/jobAi.ts`, `apps/web/lib/jobAi.test.ts`, `apps/web/app/components/client/JobAiSuggestions.tsx`, `JobAiSuggestions.test.tsx`
- Modify: `apps/web/app/components/client/ClientPostJobView.tsx` (AI column at about line 2209–2280; wire `onAskAi` of `FieldHelp`)

**Interfaces:**
- Consumes: `AiOptimizeButton` (`AiConfirmDialog.tsx`, with `label` from Task 5), `JOB_FIELD_HELP`, output shape from Task 2.
- Produces:
  - `type AiStatus = 'found'|'inferred'|'unclear'`; `interface AiField<T> {value: T | null; status: AiStatus; reason: string}`; `interface AiDeliverable {name: string; explanation: string; expected_result: string; status: AiStatus}`; `interface JobAiOutput {title?, category?, project_type?, description?, budget_min_vnd?, budget_max_vnd?, nda_required?: AiField<…>; level?: AiField<JobLevel>; skills?: AiField<string[]>; deliverables: AiDeliverable[]; target_audience?: AiField<string>; effort_days?: AiField<number>; duration_days?: AiField<number>; missing: string[]}`
  - `parseJobAiOutput(raw: string): JobAiOutput | null`: hand-written type guard; rejects wrong enums, out-of-range days, > 10 deliverables.
  - `assistInput(form: {title, category, projectType, level, skills, description, deliverables, targetAudience, effortDays, durationDays}): string` → the JSON string sent as `input` (keys snake_case as in spec §4.3).
  - `type Pick = {key: string; checked: boolean; value: unknown; replace: boolean}`
  - `applyPicks(form: WizardPatchSource, picks: Pick[]): Partial<WizardState>`: pure; only `checked` picks; a key whose form value is non-empty is applied only when `replace` is true; deliverables merged case-insensitively, capped at 10; `duration_days` also returns `deadline = addDays(today, n)` when `deadlineTouched` is false.
  - `<JobAiSuggestions mode="assist"|"import" output={JobAiOutput} form={…} onApply={(patch: Partial<WizardState>) => void} onClose={() => void} lang />`

- [ ] **Step 1: Write failing tests.**
  - `jobAi.test.ts`: `parseJobAiOutput` accepts a valid sample, returns null for `{"level":{"value":"senior",…}}`, `effort_days 0`, 11 deliverables, non-JSON. `applyPicks`: unchecked picks → `{}`; **`keeps a filled field unless Replace is chosen`** (Review Focus 1: form title "Logo A", pick title "Logo B" checked, replace false → no title in patch; replace true → `"Logo B"`); deliverables `["Logo"]` + picks `["logo","Banner"]` → `["Logo","Banner"]`; 9 existing + 3 picks → 10; duration 14 with `deadlineTouched=false` → deadline today+14, with `true` → no deadline.
  - `JobAiSuggestions.test.tsx`: assist mode → every checkbox unticked, Apply disabled until one is ticked; **import mode, `found` items pre-ticked but `onApply` not called until Apply is clicked**; closing calls `onClose` and never `onApply`; a filled field shows "Thay thế / Giữ nguyên" with "Giữ nguyên" selected; badges "Từ tài liệu" / "AI suy đoán" / "Cần xác nhận"; null `budget_min_vnd` with `unclear` → "Cần xác nhận", no checkbox (nothing to apply); `missing` rendered as a list; each deliverable shows explanation and expected result and its name is editable; **`empty suggestions show the empty state`** (Review Focus 2); `shows the remaining Credit balance after the run` (reads `useBillingMe().data.wallet` after the generation succeeded; the billing `me` query is invalidated on success).
- [ ] **Step 2: Run, expect FAIL**: `pnpm --filter web vitest run lib/jobAi JobAiSuggestions`.
- [ ] **Step 3: Implement `jobAi.ts`** with the signatures above.
- [ ] **Step 4: Implement `JobAiSuggestions.tsx`** (use `project-ui` Dialog/panel styles and the workspace look; invoke the `frontend-design` + `impeccable` skills for this UI per owner preference).
- [ ] **Step 5: Wire into `ClientPostJobView.tsx`**: in the AI column, `<AiOptimizeButton action="job_smart_assist" label="Trợ lý AI" text={assistInput(...)} onApply={(raw) => setAssist(parseJobAiOutput(raw))} />`, disabled with a reason when `charCount(title) === 0 || charCount(description) < 30`; a null parse → the "AI chưa trả được kết quả" message (the Credit was spent on a run that succeeded server-side; this path should be unreachable because ai-service validates). `FieldHelp onAskAi` opens the same button's dialog (lift its open trigger with a ref or a `requestOpen` state, following the existing `requestOpen` usage in `AiConfirmDialog`). `onApply` patch → existing setters.
- [ ] **Step 6: Run, expect PASS**, plus full web vitest, lint, typecheck.
- [ ] **Step 7: Browser check** with a real OpenAI key on local (or hand-publish `ai.generate.completed` with a sample JSON via the RabbitMQ management API as `e2e_billing.py` does): run assist, nothing changes until Apply, a filled title is kept, balance drops by 50. Screenshots to scratchpad.
- [ ] **Step 8: Commit** `feat(web): AI Smart Assist suggestions panel in the job wizard`.

**→ STOP. Report Phase 3 and wait for approval.**

---

## Phase 4: Job Import (stop for approval after Task 7)

### Task 7: `JobImportDialog` + templates

**Files:**
- Create: `apps/web/app/components/client/JobImportDialog.tsx`, `JobImportDialog.test.tsx`, `apps/web/lib/jobImport.ts`, `apps/web/lib/jobImport.test.ts`, `apps/web/public/templates/prova-job-template.docx`, `apps/web/public/templates/prova-job-template.xlsx`
- Modify: `apps/web/app/components/client/ClientPostJobView.tsx` (button at the top of step 1, only when not editing an existing job)

**Interfaces:**
- Consumes: `POST /ai/job-import/extract` (Task 4), `AiOptimizeButton` with `action="job_import"`, `parseJobAiOutput`, `JobAiSuggestions mode="import"`, the `FIELD_STEP` map already in `ClientPostJobView.tsx`.
- Produces:
  - `extractJobFile(file: File): Promise<{text: string; chars: number; truncated: boolean; format: string}>` in `jobImport.ts`: `.pdf` → `pdfjs-dist` (lazy import, `workerSrc = '/pdf.worker.min.mjs'`, `isEvalSupported: false`, as `PdfViewer.tsx` does; join `getTextContent()` items per page, cut at 8,000 code points); `.xls`/`.doc` → throws `ApiError`-like `{code: 'UNSUPPORTED_FORMAT'}` without a request; others → multipart `POST /ai/job-import/extract` through the existing `api` client.
  - `firstStepToReview(output: JobAiOutput): 1 | 2 | 3`: the lowest `FIELD_STEP` of any field that is `unclear` or listed in `missing`, else 1.

- [ ] **Step 1: Write failing tests.** `jobImport.test.ts`: `.xls` rejects with `UNSUPPORTED_FORMAT` and `fetch` is not called; `.docx` posts multipart to `/ai/job-import/extract`; `firstStepToReview` with `missing: ['budget_min_vnd']` → 3, with `level` unclear → 1. `JobImportDialog.test.tsx`: after extract it shows "Đọc được 1.234 ký tự" and the truncation note when `truncated`; **Cancel in the cost dialog → `POST /billing/ai/generations` never called**; a 415 shows "Hãy lưu lại thành .xlsx/.docx rồi tải lên"; success opens `JobAiSuggestions` in import mode (which shows the remaining balance, Task 6); the template links point to `/templates/prova-job-template.docx|.xlsx`.
- [ ] **Step 2: Run, expect FAIL**: `pnpm --filter web vitest run lib/jobImport JobImportDialog`.
- [ ] **Step 3: Implement `jobImport.ts` and `JobImportDialog.tsx`** (steps per spec §4.4; the excerpt shows the first 500 chars; use frontend-design + impeccable for the dialog).
- [ ] **Step 4: Wire into `ClientPostJobView.tsx`**: "Tạo job từ tài liệu" button + template links; on Apply → setters, then `setActiveStep(firstStepToReview(output))`. Nothing is saved (no draft API call is triggered by import itself; the existing local draft persistence may store the filled form, as it does for typing).
- [ ] **Step 5: Build the two templates** with a throwaway Python script in the scratchpad (stdlib `zipfile`, minimal OOXML: a table of fields Tiêu đề / Danh mục / Mô tả / Sản phẩm bàn giao / Đối tượng / Ngày công / Thời hạn / Ngân sách / NDA with an example column). Check that both open through the Task 3 extractor (run `extract_text` on them) and in the browser download. Commit only the two files.
- [ ] **Step 6: Run, expect PASS**, plus full web vitest, lint, typecheck, `next build`.
- [ ] **Step 7: Browser E2E** with Playwright MCP on local: upload the .docx template filled in → extract → confirm 50 → (real OpenAI or hand-published completion) → panel with badges → Apply → wizard filled, job not saved on the server (`GET /jobs/me` unchanged), balance −50. Then upload a `.xls` → message, no charge. Screenshots to scratchpad.
- [ ] **Step 8: Commit** `feat(web): create a job from a document with AI import`.

**→ STOP. Report Phase 4 and wait for approval.**

---

## Phase 5: Docs (stop for approval after Task 8)

### Task 8: ADR-059, HANDOVER, CLAUDE.md/AGENTS.md, graphify

**Files:**
- Create: `docs/decisions/059-ai-smart-job-posting.md` (Status: Proposed; D1–D13, §6.1 table, links to ADR-048/013)
- Modify: `services/job-service/HANDOVER.md` (map: "sửa gợi ý AI / import → apps/web/lib/jobAi.ts, jobImport.ts, ai-service app/assist/schema.py, app/jobimport/"), `docs/decisions/048-subscription-ai-credits.md` §8 ai-service row (+ "JSON actions: ADR-059"), `CLAUDE.md` (AI service bullet: "Trợ lý đăng job + import tài liệu: JSON qua pipeline Credit ADR-048, đọc file bằng stdlib (ADR-059)") and copy the same line into `AGENTS.md`

- [ ] **Step 1: Write the ADR and doc edits.**
- [ ] **Step 2: Run** `graphify update .` and `make lint` → clean.
- [ ] **Step 3: Commit** `docs(job-service): ADR-059 AI smart job posting` and `chore(graphify): update graph after AI job assist`.

**→ STOP. Report and ask the owner about the PR (no push until approved).**
