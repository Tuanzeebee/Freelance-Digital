# Persisted job matching — design

Date: 2026-11-20 · Branch: `feature/job-matching-persist` · ADR to write: ADR-058 "Persisted job matching"

## Goal

After a client publishes a job, the platform runs AI Matching once and keeps the result
(freelancers, scores, explanation). Reopening the job shows that saved result without running
matching again. Editing the job runs matching again only when a field the ranker reads has
changed; any other edit keeps the saved result. The AI Matching Engine page shows the result
per job.

## Today

- `apps/web/app/components/client/ClientAIMatchingView.tsx` calls `POST /matching/match`
  (ai-service through the gateway) from the browser every time the page opens. The result
  lives only in the in-memory react-query cache, keyed by `[job.id, job.updated_at]`, so a
  reload runs matching again and any edit (budget, deadline...) runs it again.
- ai-service ranks on `title`, `description` and `required_skills` only
  (`services/ai-service/app/matching/schemas.py`); `budget` and `experience_level` are
  accepted but unused, and `category` is not sent.
- The sidebar entry "AI Matching Engine" with no job selected shows an empty state
  ("Pick a job in Manage Jobs").

## Decisions

| # | Decision | Why |
|---|----------|-----|
| D1 | Rerun only when an input the ranker reads changes: title, description, skills (and top_k). | Category and experience level do not change the ranking today; rerunning on them wastes a run. When the ranker starts using a field, it is added to the request payload and the hash follows automatically. |
| D2 | job-service stores the result; ai-service computes it; they talk through RabbitMQ (`job.match_requested` → `job.matched`). | Keeps "no direct service-to-service call"; runs even if the client closed the tab; one place (job-service) decides when to rerun. Same request/reply shape as `image.moderate` → `image.moderated` (ADR-035). |
| D3 | One row per job holding the latest result; no history. | Only the current version of the job matters. |
| D4 | Mobile is out of scope. | Same API can be wired into `job_recommendations_screen.dart` later. |
| D5 | The ranker text of an `nda` job is its public `summary`, never its `description`; a public job sends its `description`. | HANDOVER rules 29/32: nda details never leave job-service in a message, and `job.outbox` keeps payloads after publishing. A public job's description is already public through `GET /jobs/:id`. Matching for nda jobs is somewhat weaker (title, summary, skills). |

## Data (job-service, migration `0023_job_matches`)

```sql
CREATE TABLE job.job_matches (
  job_id           uuid PRIMARY KEY REFERENCES job.jobs(id),
  input_hash       text NOT NULL,                     -- input of the latest requested run
  result_hash      text,                              -- input that produced `matches`; NULL before the first result
  status           text NOT NULL CHECK (status IN ('pending','ready','failed')),
  retrieval_method text,
  matches          jsonb NOT NULL DEFAULT '[]',
  error            text,
  requested_at     timestamptz NOT NULL,
  matched_at       timestamptz
);
```

- `job_id` is the primary key, so it is already indexed.
- `matches` is a display snapshot, never joined:
  `[{id, username, title, skills, final_score, retrieval_score, skill_match_score, explanation}]`.
- Down migration drops the table. `job.jobs` is not changed, so no job query changes.

### Match input hash

`sha256` (hex) of the canonical JSON
`{"title", "description", "skills", "top_k"}` where:

- `title` is the job's stored title; `description` is the job's `description` for a public job and its
  `summary` for an `nda` job (D5), both as stored after `tidy()`;
- `skills` are lower-cased, de-duplicated and sorted;
- `top_k` is the constant `matchTopK = 10`.

Changing budget, deadline, NDA terms, attachments, category or level leaves the hash unchanged.
For an `nda` job, editing the confidential description leaves it unchanged too; editing `summary` changes it.
Switching visibility changes which text is used, so it changes the hash when the two texts differ.
The same function builds the queue payload, so payload and hash cannot drift.

## Flow

1. **Request.** On `Publish`, and on `Update` of an `open` job whose new hash differs from
   `job_matches.input_hash` (or that has no row), inside the same transaction as the job save:
   - upsert `job_matches` to `status='pending', input_hash=<new>, requested_at=now()`
     (keep `matches` and `result_hash` so the page can show the old list while the new run is pending);
   - enqueue through the outbox `job.match_requested`
     `{schema_version:1, job_id, input_hash, title, description, required_skills, top_k}`
     (`description` per D5). Drafts never enqueue.
   - `job.match_requested` is published best effort (`queue.Mandatory` returns false for it, like
     `image.moderate`): a stack without ai-service must not hold the outbox behind it. A lost request
     leaves the row `pending`; the page times out and offers "Retry".
2. **Compute.** ai-service `app/matching/job_consumer.py`, queue `ai-service.job-match`,
   bound to `job.match_requested` on `fdasmart.events`. Runs the same ranking function that
   `POST /matching/match` uses, then publishes `job.matched`
   `{schema_version:1, job_id, input_hash, retrieval_method, matches}`; on a ranking error it
   publishes `job.matched` with `error` and no matches. Logs carry `job_id` only, never job
   text (NDA jobs). Malformed messages are logged and acked, like the match-card consumer.
3. **Store.** job-service handles `job.matched` (new entry in the consumer handler map in
   `main.go`): one `UPDATE job_matches ... WHERE job_id=$1 AND input_hash=$2`. A result for an
   older input updates zero rows and is dropped.
   Success sets `status='ready', result_hash=input_hash, matches, retrieval_method, matched_at, error=NULL`;
   an error sets `status='failed', error` and keeps the previous matches and `result_hash`.
4. **Manual rerun.** `POST /jobs/:id/matches/refresh` re-enqueues with the current hash and sets
   `status='pending'`, for picking up freelancers who registered later.
5. **Closed or deleted job.** The row stays so the owner can still look at it; nothing reruns.

## API (job-service via gateway, standard envelope)

| Route | Who | Response |
|---|---|---|
| `GET /jobs/:id/matches` | job owner only; anyone else gets 404 like other owner-only job routes | `200 {status, stale, retrieval_method, matches[], matched_at, requested_at}` |
| `POST /jobs/:id/matches/refresh` | job owner, job `open` | `202 {status:'pending'}`; job not open → `409` |

- `status='none'` when the job has no row yet (jobs published before this feature). The page
  then calls `refresh` once by itself, so no backfill script is needed.
- `stale=true` when `result_hash` is set and differs from `input_hash` (edited, new run pending):
  the page keeps showing the old list with a "updating for the new job version" label.
- Gateway: `/jobs/*` is already proxied, no gateway change. `refresh` gets its own job-service
  rate limit `h.rateLimit("match", 30, time.Minute)` per account, like the other job routes.

## Web (existing AI Matching Engine page)

- Data source: `GET /jobs/:id/matches` replaces `matchFreelancers()`. While `pending`, poll every
  3 s; after 60 s without a result show the failed state with "Retry" (calls `refresh`).
- A job picker at the top: dropdown of the client's `open` jobs (from `GET /me/jobs?status=open`,
  titles only; the selected job's status shows in the AI Analysis card). Opening the sidebar entry with no job selects the most recent open job instead
  of the empty state; no open jobs keeps the empty state with a link to Post Job.
- "AI Analysis" card: "Saved at 14:32 · matches the current job version", or the stale label.
  "Run again" calls `refresh`.
- Freelancer list, profile view and invite flow stay as they are.
- Built with the existing page styles; `frontend-design` and `impeccable` skills are used when
  building it. No mockup planned (small change); one is made with Codex CLI if the owner asks.

## Tests

- **Go usecase** (`TestUsecaseName_Scenario_ExpectedResult`):
  - `TestMatchHash_SkillOrderAndCase_SameHash`, `TestMatchHash_BudgetChange_SameHash`,
    `TestMatchHash_SkillAdded_NewHash`;
  - `TestPublish_OpenJob_EnqueuesMatchRequest`, `TestUpdate_DraftJob_NoMatchRequest`;
  - `TestUpdate_SkillsChanged_EnqueuesMatchRequest`, `TestUpdate_BudgetOnly_NoMatchRequest`;
  - `TestOnJobMatched_StaleHash_Ignored`, `TestOnJobMatched_Error_SetsFailedKeepsMatches`;
  - `TestRefresh_ClosedJob_ReturnsInvalidState`, `TestMatches_NotOwner_NotFound`.
- **Go integration:** migration up/down; publish writes the job, the `job_matches` row and the
  outbox message in one transaction; handler owner check and response shape.
- **Python (pytest):** `job_consumer.handle_message` — valid payload publishes ranked matches with
  the same `input_hash`; malformed JSON is dropped; ranker exception publishes `error`.
- **Web (Vitest + Testing Library):** pending, ready, stale, failed and none states; job picker
  switching; "Run again" calls refresh.
- **E2E:** publish a job → result appears; edit budget → `matched_at` unchanged; edit skills →
  new result with a new `matched_at`.

## Docs

- ADR-058 "Persisted job matching" (D1–D4 above).
- `services/job-service/HANDOVER.md`: new table, events, routes, and the stale-result rule.
- `CLAUDE.md` / `AGENTS.md`: one line under job-service mentioning ADR-058 (owner approves the line).

## Out of scope

- Mobile screen.
- Using category or experience level in ranking.
- Rerunning saved results automatically when new freelancers register (manual "Run again" covers it).
