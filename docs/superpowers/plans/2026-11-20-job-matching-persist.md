# Persisted Job Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (owner rule: native execution, no subagents, stop after each phase for approval). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run AI Matching once when a job is published, store the result in job-service, rerun only when the ranker's input changes, and show the stored result per job on the AI Matching Engine page.

**Architecture:** job-service computes a hash of the ranker payload and, in the same transaction as the job save, upserts `job.job_matches` and enqueues `job.match_requested` through its outbox. An ai-service consumer ranks with the existing `/match` code and publishes `job.matched`; job-service stores it only if its hash is still the current one. The web page reads `GET /jobs/:id/matches` and polls while pending.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate (job-service) · Python 3.11 + aio_pika (ai-service) · Next.js 14 + react-query + Vitest (web) · RabbitMQ topic exchange `fdasmart.events`.

**Spec:** `docs/superpowers/specs/2026-11-20-job-matching-persist-design.md`

## Global Constraints

- No new dependency anywhere.
- Ranker payload / hash input: `{"title","description","skills","top_k"}`; `description` = job `description` for a public/anonymous job, job `summary` for an `nda` job (D5); skills lower-cased, de-duplicated, sorted; `top_k` = `matchTopK = 10`. Hash = lowercase hex `sha256` of that JSON.
- Routing keys: `job.match_requested` (job-service → ai-service), `job.matched` (ai-service → job-service). Exchange `fdasmart.events`. Both payloads carry `schema_version: 1`.
- `job.match_requested` is best effort: `queue.Mandatory("job.match_requested") == false`.
- ai-service queue name `ai-service.job-match`. Logs carry `job_id` only, never job text.
- Status values: `pending | ready | failed` in the table; the API also returns `none` when no row exists.
- API envelope is the project standard (`OK`/`Fail` helpers in `internal/handler`). Non-owner → 404 `NOT_FOUND`. Refresh on a non-open job → 409.
- Refresh rate limit: `h.rateLimit("match", 30, time.Minute)`.
- Web polling: every 3 s while `pending`; after 60 s show the failed state with "Retry".
- Go errors wrapped with context (`fmt.Errorf("JobUsecase.Matches: %w", err)`), never bare `return err`.
- Go integration tests run with `bash scripts/go-test.sh job-service <go test args>` (throwaway Postgres; never the dev DB). Add `WITH_RABBIT=1` only for broker tests.
- Before editing job-service, read `services/job-service/HANDOVER.md` rules 29–32.

## Review Focus

1. **Rapid successive edits** (skills changed twice before ai-service answers): the first answer must be dropped, the second stored. → `TestMatch_OnJobMatched_OlderHash_Ignored` (Task 3).
2. **ai-service not running** (`make up` core stack): publishing a job must still succeed and later job events must still flow. → `TestMandatory_MatchRequested_BestEffort` (Task 2).
3. **NDA job edited only in its confidential description**: no rerun, and the description never appears in the outbox. → `TestMatch_UpdateNDADescriptionOnly_NoRequest_NoDescriptionInOutbox` (Task 2).
4. **Job published before this feature** (no row): page shows "none" then triggers one refresh, not a loop. → Vitest `none state calls refresh once` (Task 6).
5. **Closed job with a stored result**: owner can still read it; refresh returns 409; another client gets 404. → `TestMatch_ClosedJob_ReadableRefresh409` and `TestMatch_NotOwner_NotFound` (Task 4).

---

## Phase 1 — job-service (Tasks 1–4) · stop for owner approval after Task 4

### Task 1: Match input and hash

**Files:**
- Create: `services/job-service/internal/usecase/matching.go`
- Test: `services/job-service/internal/usecase/matching_test.go`

**Interfaces:**
- Produces:
  - `const matchTopK = 10`
  - `type MatchInput struct { Title string \`json:"title"\`; Description string \`json:"description"\`; Skills []string \`json:"skills"\`; TopK int \`json:"top_k"\` }`
  - `func matchInputOf(j *entity.Job) MatchInput` — applies D5 and skill normalisation.
  - `func (m MatchInput) Hash() string` — hex sha256 of `json.Marshal(m)`.

- [ ] **Step 1: Write the failing tests** (plain unit tests, no DB)

```go
func TestMatchInput_SkillOrderAndCase_SameHash(t *testing.T) {
	a := &entity.Job{Title: "T", Description: "D", Skills: []string{"React", "go"}, Visibility: "public"}
	b := &entity.Job{Title: "T", Description: "D", Skills: []string{"GO", "react", "react"}, Visibility: "public"}
	if matchInputOf(a).Hash() != matchInputOf(b).Hash() { t.Fatal("hash differs") }
	if got := matchInputOf(b).Skills; !slices.Equal(got, []string{"go", "react"}) { t.Fatalf("skills = %v", got) }
}
func TestMatchInput_BudgetDeadlineCategoryLevel_SameHash(t *testing.T) // change BudgetMaxVND, Deadline, Category, Level → equal hash
func TestMatchInput_SkillAdded_NewHash(t *testing.T)                   // add a skill → different hash
func TestMatchInput_NDA_UsesSummaryNotDescription(t *testing.T) {
	j := &entity.Job{Title: "T", Description: "SECRET", Summary: "public bit", Visibility: "nda"}
	if m := matchInputOf(j); m.Description != "public bit" || m.TopK != 10 { t.Fatalf("%+v", m) }
}
```

- [ ] **Step 2: Run, expect FAIL (undefined: matchInputOf)**
  Run: `bash scripts/go-test.sh job-service ./internal/usecase -run TestMatchInput -v`
- [ ] **Step 3: Implement** in `matching.go` (`strings.ToLower`, de-dup with `slices.Sort` + `slices.Compact`; never mutate `j.Skills`).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(job-service): match input hash for persisted matching`

### Task 2: Table, repository, enqueue on publish/update

**Files:**
- Create: `services/job-service/migrations/0023_job_matches.up.sql`, `0023_job_matches.down.sql`
- Create: `services/job-service/internal/repository/matches.go`
- Create: `services/job-service/internal/entity/match.go`
- Modify: `services/job-service/internal/usecase/job_usecase.go` (`Publish` ~L244, `Update` ~L168)
- Modify: `services/job-service/internal/usecase/matching.go`
- Modify: `services/job-service/internal/queue/consumer.go` (`Mandatory`)
- Test: `services/job-service/internal/usecase/matching_integration_test.go`, `services/job-service/internal/queue/consumer_test.go` (add to the existing file if present)

**Interfaces:**
- Consumes: `matchInputOf`, `MatchInput.Hash` (Task 1); `enqueue` via `tx.Enqueue(ctx, queue.ExchangePlatformEvents, key, payload)`.
- Produces:
  - `entity.JobMatches{JobID uuid.UUID; InputHash string; ResultHash string /* "" = NULL */; Status string; RetrievalMethod string; Matches json.RawMessage; Error string; RequestedAt time.Time; MatchedAt *time.Time}`
  - `func (t *Tx) JobMatches(ctx, jobID uuid.UUID) (*entity.JobMatches, error)` — `nil, nil` when no row.
  - `func (t *Tx) RequestMatches(ctx, jobID uuid.UUID, inputHash string, at time.Time) error` — upsert: insert pending row, or on conflict set `input_hash, status='pending', requested_at, error=NULL` keeping `matches`/`result_hash`.
  - `func (t *Tx) StoreMatches(ctx, jobID uuid.UUID, inputHash, method string, matches json.RawMessage, errMsg string, at time.Time) (bool, error)` — the conditional `UPDATE ... WHERE job_id=$1 AND input_hash=$2`; `true` when a row changed. `errMsg != ""` → `status='failed', error=errMsg` (keeps matches/result_hash); else `status='ready', result_hash=input_hash, matches, retrieval_method, matched_at=at, error=NULL`.
  - `func (s *Store) JobMatches(ctx, jobID uuid.UUID) (*entity.JobMatches, error)` (non-tx read for GET).
  - `const TopicMatchRequested = "job.match_requested"` and `TopicMatched = "job.matched"` in `usecase/events.go`.
  - `func requestMatching(ctx context.Context, tx *repository.Tx, j *entity.Job, now time.Time, force bool) error` in `matching.go`: computes the input; when `!force` and the row's `InputHash` equals the new hash, returns nil; otherwise `RequestMatches` + enqueue `job.match_requested` with payload `{event_id, schema_version:1, job_id, input_hash, title, description, required_skills, top_k, occurred_at}` (its own struct, not `jobEvent`).

Migration body (schema `job`, like every other table):

```sql
CREATE TABLE job.job_matches (
    job_id           UUID PRIMARY KEY REFERENCES job.jobs(id),
    input_hash       TEXT NOT NULL,
    result_hash      TEXT,
    status           TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
    retrieval_method TEXT,
    matches          JSONB NOT NULL DEFAULT '[]',
    error            TEXT,
    requested_at     TIMESTAMPTZ NOT NULL,
    matched_at       TIMESTAMPTZ
);
```
Down: `DROP TABLE IF EXISTS job.job_matches;`

- [ ] **Step 1: Write the failing integration tests** (use `newEnv`, `clientViewer`, `validInput`, `e.open`, `e.draft`, `e.outbox` from the existing test files)

```go
func TestMatch_Publish_RowPendingAndOneRequest(t *testing.T) {
	// e.open(v, validInput(tag)) → row status "pending", input_hash == matchInputOf(job).Hash(),
	// exactly 1 outbox row with key "job.match_requested"; wantKeys(r, "event_id","schema_version","job_id",
	// "input_hash","title","description","required_skills","top_k","occurred_at"); Fields["top_k"] == 10.
}
func TestMatch_UpdateDraft_NoRequest(t *testing.T)            // e.draft + Update → no row, 0 outbox rows of that key
func TestMatch_UpdateBudgetOnly_NoNewRequest(t *testing.T)    // open, Update with new BudgetMaxVND → still 1 request
func TestMatch_UpdateSkills_NewRequestNewHash(t *testing.T)   // open, Update skills → 2 requests, row input_hash changed, status pending
func TestMatch_UpdateNDADescriptionOnly_NoRequest_NoDescriptionInOutbox(t *testing.T)
	// nda job (published via e.publish), Update description only → still 1 request;
	// no outbox row of this job contains the description text (strings.Contains on r.Raw).
```

```go
// queue/consumer_test.go
func TestMandatory_MatchRequested_BestEffort(t *testing.T) {
	if Mandatory("job.match_requested") { t.Fatal("must be best effort") }
	if !Mandatory("job.closed") { t.Fatal("job events stay mandatory") }
}
```

- [ ] **Step 2: Run, expect FAIL**
  Run: `bash scripts/go-test.sh job-service ./internal/usecase ./internal/queue -run 'TestMatch_|TestMandatory_' -v`
- [ ] **Step 3: Implement** migration, entity, repository methods, `requestMatching`, and `Mandatory` (add `routingKey != "job.match_requested"`; queue package must not import usecase, so use the literal or a const in `queue`). Call `requestMatching(ctx, tx, j, now, false)` in `Publish` just before `tx.SaveJob` returns (only on the draft→open path, not the already-open early return) and in `Update` after `recordRevision` when `j.Status == statusOpen`.
- [ ] **Step 4: Run, expect PASS**, then the whole package: `bash scripts/go-test.sh job-service ./... -p 1` (existing outbox-count tests may need the new key filtered; fix such tests only by filtering on routing key, never by loosening their assertions).
- [ ] **Step 5: Commit** `feat(job-service): store and request job matching on publish and edit`

### Task 3: Consume `job.matched`

**Files:**
- Modify: `services/job-service/internal/usecase/matching.go`
- Modify: `services/job-service/main.go` (~L162 handler map)
- Test: `services/job-service/internal/usecase/matching_integration_test.go`

**Interfaces:**
- Consumes: `Tx.StoreMatches` (Task 2).
- Produces: `func (u *JobUsecase) OnJobMatched(ctx context.Context, body []byte) error` — payload `{schema_version, job_id, input_hash, retrieval_method, matches, error}`. Bad JSON, missing `job_id`/`input_hash` → `fmt.Errorf("JobUsecase.OnJobMatched: %w", queue.ErrPermanent)`. Zero rows updated → `nil` (stale result, ack). `matches` stored as received (`json.RawMessage`, `[]` if absent).

- [ ] **Step 1: Write the failing tests**

```go
func TestMatch_OnJobMatched_CurrentHash_Ready(t *testing.T)     // status "ready", result_hash == input_hash, matches len 2, matched_at set
func TestMatch_OnJobMatched_OlderHash_Ignored(t *testing.T)
	// publish (hash h1), update skills (hash h2), deliver result for h1 → row stays pending, matches "[]";
	// deliver for h2 → ready.
func TestMatch_OnJobMatched_Error_FailedKeepsMatches(t *testing.T) // ready with 2 matches, refresh, deliver error → "failed", still 2 matches
func TestMatch_OnJobMatched_BadPayload_Permanent(t *testing.T)     // errors.Is(err, queue.ErrPermanent)
```

- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh job-service ./internal/usecase -run TestMatch_OnJobMatched -v`
- [ ] **Step 3: Implement** `OnJobMatched` (single `InTx` + `StoreMatches`); add `usecase.TopicMatched: jobs.OnJobMatched` to the `RunConsumer` map in `main.go` (the queue `job-service.anchors` binds it automatically).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(job-service): store ai-service matching results`

### Task 4: Read and refresh routes

**Files:**
- Modify: `services/job-service/internal/usecase/matching.go`
- Create: `services/job-service/internal/handler/matches.go`
- Modify: `services/job-service/internal/handler/handler.go` (`Register`, next to the other `/jobs/:id/...` routes)
- Test: `services/job-service/internal/usecase/matching_integration_test.go`, `services/job-service/internal/handler/matches_test.go` (follow `handler_test.go` setup)

**Interfaces:**
- Produces:
  - `type MatchesView struct { Status string \`json:"status"\`; Stale bool \`json:"stale"\`; RetrievalMethod string \`json:"retrieval_method"\`; Matches json.RawMessage \`json:"matches"\`; RequestedAt *time.Time \`json:"requested_at"\`; MatchedAt *time.Time \`json:"matched_at"\` }`
  - `func (u *JobUsecase) Matches(ctx context.Context, v Viewer, jobID uuid.UUID) (*MatchesView, error)` — owner only (job missing, deleted or not the viewer's → `ErrNotFound`); no row → `Status:"none", Matches:[]`; `Stale = ResultHash != "" && ResultHash != InputHash`.
  - `func (u *JobUsecase) RefreshMatches(ctx context.Context, v Viewer, jobID uuid.UUID) (*MatchesView, error)` — owner only; status not open → `ErrInvalidState`; `lockJob` then `requestMatching(ctx, tx, j, now, true)`.
  - Routes: `api.Get("/jobs/:id/matches", requireIdentity, read, h.jobMatches)` → 200; `api.Post("/jobs/:id/matches/refresh", requireIdentity, h.rateLimit("match", 30, time.Minute), h.refreshMatches)` → 202 with the view. Errors through the existing `fail(c, op, err)` mapping (`ErrNotFound` 404, `ErrInvalidState` 409).

- [ ] **Step 1: Write the failing tests**

```go
func TestMatch_Matches_NoRow_None(t *testing.T)               // job opened before this feature: delete its row → Status "none", Matches "[]"
func TestMatch_Matches_Edited_Stale(t *testing.T)             // ready for h1, update skills → Stale true, old matches still returned
func TestMatch_NotOwner_NotFound(t *testing.T)                // other client → errors.Is(err, ErrNotFound) for both Matches and RefreshMatches
func TestMatch_ClosedJob_ReadableRefresh409(t *testing.T)     // close → Matches ok, RefreshMatches errors.Is ErrInvalidState
func TestMatch_Refresh_SameHash_EnqueuesAgain(t *testing.T)   // 2 outbox requests with equal input_hash, status pending
func TestHandler_Matches_EnvelopeAndRefresh202(t *testing.T)  // GET 200 data.status; POST refresh 202
```

- [ ] **Step 2: Run, expect FAIL** — `bash scripts/go-test.sh job-service ./internal/usecase ./internal/handler -run 'TestMatch_|TestHandler_Matches' -v`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the whole service, expect PASS:** `bash scripts/go-test.sh job-service ./... -p 1 -cover` (usecase coverage must stay ≥ 80%); `go vet ./...` locally with `export GOPATH="$USERPROFILE/go"`.
- [ ] **Step 5: Commit** `feat(job-service): GET /jobs/:id/matches and refresh`
- [ ] **Step 6: STOP — report Phase 1 to the owner and wait for approval.**

---

## Phase 2 — ai-service (Task 5) · stop for owner approval

### Task 5: `job.match_requested` consumer

**Files:**
- Create: `services/ai-service/app/matching/job_consumer.py`
- Modify: `services/ai-service/main.py` (lifespan: start and cancel `run_job_match_consumer` next to `run_profile_consumer`)
- Test: `services/ai-service/app/matching/tests/test_job_consumer.py`

**Interfaces:**
- Consumes: `app.matching.router.match(req: MatchRequest) -> MatchResponse` (cached); `MatchRequest(title, description, required_skills, top_k)`.
- Produces:
  - `EXCHANGE = "fdasmart.events"`, `TOPIC_REQUEST = "job.match_requested"`, `TOPIC_RESULT = "job.matched"`, `QUEUE = "ai-service.job-match"`.
  - `def handle_job_match(event: dict, rank=None) -> dict | None` — `None` when `job_id` or `input_hash` is missing (caller logs and acks). Otherwise returns `{"schema_version": 1, "job_id", "input_hash", "retrieval_method", "matches": [m.model_dump() ...]}`; any exception from ranking (including pydantic validation) returns the same keys with `"matches": []`, `"retrieval_method": None`, `"error": "<ExceptionClass>"` (class name only, no job text). `rank` defaults to `router.match` (injected in tests).
  - `async def run_job_match_consumer(rabbit_url: str, max_backoff: float = 30.0) -> None` — same shape as `run_profile_consumer` + the publish of `app/moderation/consumer.py` (persistent message, `routing_key=TOPIC_RESULT`); ranking via `asyncio.to_thread`.

- [ ] **Step 1: Write the failing tests**

```python
def test_handle_job_match_returns_ranked_with_same_hash():
    fake = lambda req: MatchResponse(retrieval_method="bm25", matches=[...one MatchedFreelancer...])  # build with schemas
    out = handle_job_match({"job_id": "j1", "input_hash": "h1", "title": "React dev", "description": "",
                            "required_skills": ["react"], "top_k": 10}, rank=fake)
    assert out["job_id"] == "j1" and out["input_hash"] == "h1" and out["schema_version"] == 1
    assert out["retrieval_method"] == "bm25" and len(out["matches"]) == 1 and "error" not in out

def test_handle_job_match_missing_hash_returns_none(): ...
def test_handle_job_match_ranker_error_publishes_error_without_text():
    # rank raises RuntimeError("React dev secret") → out["error"] == "RuntimeError", matches == [], "secret" not in json.dumps(out)
```
(Check `MatchResponse` fields in `app/matching/schemas.py` before building the fake.)

- [ ] **Step 2: Run, expect FAIL** — `cd services/ai-service && python -m pytest app/matching/tests/test_job_consumer.py -v` (or in the ai-service container if local deps are missing: `docker compose run --rm ai-service python -m pytest app/matching/tests/test_job_consumer.py -v`).
- [ ] **Step 3: Implement** `job_consumer.py` and wire it in `main.py`.
- [ ] **Step 4: Run, expect PASS**, then `python -m pytest app/matching -q`.
- [ ] **Step 5: Commit** `feat(ai-service): rank job.match_requested and publish job.matched`
- [ ] **Step 6: Live check**: `make up-full` (or core + ai-service), publish a job in the web app, confirm `GET /api/v1/jobs/:id/matches` turns `ready` within seconds; `docker compose logs ai-service` shows only `job_id`. STOP — report to the owner.

---

## Phase 3 — web (Task 6) · stop for owner approval

Before UI work invoke `frontend-design:frontend-design` and `impeccable`; follow `apps/web/AGENTS.md` and `apps/web/DESIGN.md` (DESIGN.md wins). Mockup only if the owner asks (Codex CLI).

### Task 6: AI Matching Engine page reads stored results

**Files:**
- Modify: `apps/web/lib/jobs.ts` (remove `matchFreelancers` ~L1098; add the hook below)
- Modify: `apps/web/lib/jobs.test.ts` (drop the `matchFreelancers` tests ~L480–500; add hook tests)
- Modify: `apps/web/app/components/client/ClientAIMatchingView.tsx`
- Modify: `apps/web/app/components/client/ClientAIMatchingView.test.tsx`
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` (~L759: pass `onSelectJob`)

**Interfaces:**
- Produces in `lib/jobs.ts`:
  - `export interface JobMatches { status: 'none' | 'pending' | 'ready' | 'failed'; stale: boolean; retrieval_method: string; matches: MatchedFreelancer[]; requested_at: string | null; matched_at: string | null }`
  - `export function useJobMatches(jobId?: string)` — `useQuery` key `jobKeys.matches(id)` → `api<JobMatches>(\`/jobs/${id}/matches\`)`, `refetchInterval: (q) => q.state.data?.status === 'pending' ? 3000 : false`.
  - `export const refreshJobMatches = (id: string) => api<JobMatches>(\`/jobs/${id}/matches/refresh\`, { method: 'POST' })` (check `RequestOptions` for the method field name).
- `ClientAIMatchingView` props gain `onSelectJob: (job: Job) => void`; the picker lists `useMyJobs('open')` titles. With no `job` prop and at least one open job, it calls `onSelectJob(first)` once.
- Page behaviour: `none` → call `refreshJobMatches` once per job id (ref guard) and show searching; `pending` → searching, plus the old list with "Đang cập nhật theo bản job mới / Updating for the new job version" when `stale`; still pending 60 s after `requested_at` → failed state; `failed` → error card with "Thử lại / Retry" (refresh); `ready` → "Kết quả lưu lúc HH:mm · khớp với bản job hiện tại / Saved at HH:mm · matches the current job version"; "Chạy lại / Run again" → refresh then invalidate the query.

- [ ] **Step 1: Write the failing tests** (mock `api` as the existing test does; drop the `matchFreelancers` mock)
  - `ready state shows the saved list and saved-at line`
  - `pending + stale shows old list with updating label`
  - `none state calls refresh once` (render twice / rerender → `refresh` called exactly 1 time)
  - `failed state Retry calls refresh`
  - `pending past 60 s shows the failed state` (fake timers, `requested_at` 61 s ago)
  - `no job selected picks the first open job` (`onSelectJob` called with it)
- [ ] **Step 2: Run, expect FAIL** — `cd apps/web && pnpm vitest run app/components/client/ClientAIMatchingView.test.tsx lib/jobs.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS**, then `pnpm vitest run`, `pnpm tsc --noEmit`, `pnpm lint`, `pnpm build` (the 6 known `DashboardView` failures with `NEXT_PUBLIC_PRIVY_APP_ID` set are baseline; run without it).
- [ ] **Step 5: Commit** `feat(web): AI Matching Engine shows stored results per job`
- [ ] **Step 6: Live check in the browser** (Playwright MCP or manual): publish → result; edit budget → "Saved at" unchanged; edit skills → stale label then new time. STOP — report to the owner with screenshots.

---

## Phase 4 — E2E and docs (Task 7) · stop for owner approval

### Task 7: E2E, ADR-058, HANDOVER

**Files:**
- Modify: `services/asset-service/test/e2e/e2e_job.py` (new section in its existing step style)
- Create: `docs/decisions/058-persisted-job-matching.md`
- Modify: `services/job-service/HANDOVER.md` (new rule: the stale-result rule, D5, best-effort key; map entry "matching → `usecase/matching.go`, `repository/matches.go`, `handler/matches.go`")
- Modify (owner approves the line first): `CLAUDE.md` and `AGENTS.md` — job-service line gains "kết quả AI Matching lưu theo job (ADR-058)"

- [ ] **Step 1: E2E section**: publish job → poll `GET /jobs/:id/matches` until `ready` (≤ 30 s); update budget → `matched_at` unchanged and no new `job.match_requested` in `job.outbox`; update skills → new `matched_at`; another client → 404; close → refresh 409.
- [ ] **Step 2: Run** the E2E per `services/asset-service/test/e2e/README.md`, expect all green (record the count).
- [ ] **Step 3: Write ADR-058** (Status: Proposed; D1–D5 from the spec, plus the consequences: no history, nda jobs ranked on summary, lost request → pending until Retry).
- [ ] **Step 4: HANDOVER + CLAUDE/AGENTS line**, then `graphify update .`
- [ ] **Step 5: Commit** `test(job-service): e2e for persisted matching` and `docs(job-service): ADR-058 persisted job matching`
- [ ] **Step 6: STOP — owner review; then push + PR into main when asked.**
