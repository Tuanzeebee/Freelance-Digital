# Guided Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Owner rule: native execution (no subagents), STOP after each task for owner approval.

**Goal:** Web workspace tours — a main tour after onboarding + basic profile, one tour per key screen on first visit, replay from a ? button and from Settings; "seen" stored in user-service.

**Architecture:** user-service gets `accounts.tours_seen text[]`, exposed in `GET /me` and set by `PUT /me/tours/:id`. The web keeps tour content as data in `lib/tours.ts`; a `TourProvider` inside `DashboardView` decides when to start a tour (500 ms poll) and renders a self-written `TourOverlay` (spotlight + popover, `motion`). Elements are marked with `data-tour="..."`.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx, golang-migrate · Next.js 14, React 18, `motion`, `lucide-react`, Vitest + Testing Library · Playwright (`playwright-core` CJS script like `uat_web_licenses.cjs`).

**Spec:** `docs/superpowers/specs/2026-11-17-guided-tour-design.md`

## Global Constraints

- No new dependency (web or Go).
- Tour ids, exactly: `main`, `manage-jobs`, `ai-matching`, `job-list`, `my-proposals`, `contracts`, `messages`, `wallet`, `asset-marketplace`. Same list in `entity.TourIDs` and `TOUR_IDS`.
- API envelope `{success,data,error,meta}`; Go errors wrapped `fmt.Errorf("<layer>.<Func>: %w", err)`; layers handler → usecase → repository → entity.
- Schema only through migration `0020_account_tours`.
- Every user-visible string has VN and EN; tour text only describes features that exist today; crypto wallet text says "demo Fuji" (ADR-011).
- UI follows `apps/web/DESIGN.md`; invoke `frontend-design` + `impeccable` before Task 3 and Task 4 UI work (owner rule).
- Go tests: `bash scripts/go-test.sh user-service ./...` (never `go test` on host). Web: `npm --prefix apps/web test -- <file>`, `npm --prefix apps/web run typecheck`, `npm --prefix apps/web run lint`.
- Commit scopes: `feat(user-service)`, `feat(web)`, `test(web)`, `docs(...)`, `chore(graphify)`; end every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Deviation from spec (simpler, same behavior):** instead of a hook on `ProfileBasicsDialog` close and a 1.5 s wait, the provider polls every 500 ms and starts a tour only when no `[role="dialog"][aria-modal="true"]` is open and the tour's first target is visible. This covers "after the profile dialog closes", "data still loading" and "other modal open" with one rule and no prop plumbing through `ClientLayout`'s three `DashboardView` call sites.

## Review Focus

1. Narrow screen (< `lg`): the sidebar `<aside>` is `hidden`, so sidebar steps have size 0 → skipped, header steps still shown; if every step is hidden the tour does not auto-start and is not marked seen. (Task 2 `nextVisibleStep` tests, Task 3 provider test.)
2. User changes screen (sidebar, role switch) while a screen tour runs → that tour closes and is NOT marked seen, so it shows again next visit. The main tour is not closed by screen changes. (Task 3.)
3. Double click on "Xong"/"Done" or Esc right after → `markTourSeen` called once. (Task 3.)
4. `PUT /me/tours/:id` fails (offline, 5xx) → tour still counts as seen for this session, no error shown. (Task 2.)
5. Language switch while a tour is open → popover text switches language on the same step. (Task 3.)

---

### Task 1: user-service — store seen tours

**Files:**
- Create: `services/user-service/migrations/0020_account_tours.up.sql`, `0020_account_tours.down.sql` (SQL exactly as spec §1)
- Create: `services/user-service/internal/entity/tour.go`
- Create: `services/user-service/internal/usecase/tour_usecase.go`, `tour_usecase_test.go`
- Create: `services/user-service/internal/handler/me_tours_test.go`
- Modify: `services/user-service/internal/entity/account.go` (field), `internal/repository/account_repository.go` (`accountColumns`, `scan`, interface + `MarkTourSeen`), `internal/handler/me_handler.go` (field, route, handler), `main.go:293` (constructor arg), `internal/handler/me_onboarding_test.go:41` (constructor arg), `internal/usecase/rbac_usecase_test.go` (`fakeAccountRepo.MarkTourSeen`)

**Interfaces:**
- Produces (HTTP): `PUT /api/v1/me/tours/:id` → `200 {data:{tours_seen:[...]}}`, `400 UNKNOWN_TOUR`, `401 UNAUTHENTICATED`, `500 INTERNAL`. `GET /api/v1/me` → `data.account.tours_seen: string[]` (never null).
- Produces (Go): `entity.TourIDs []string`; `Account.ToursSeen []string \`json:"tours_seen"\``; `AccountRepository.MarkTourSeen(ctx, id uuid.UUID, tour string) ([]string, error)` (returns the array after the update, via `UPDATE ... RETURNING tours_seen`; when the id is already present the UPDATE matches no row, so fall back to `SELECT tours_seen`); `usecase.ErrUnknownTour`; `usecase.NewTourUsecase(accounts repository.AccountRepository) *TourUsecase`; `(*TourUsecase).MarkSeen(ctx, accountID uuid.UUID, tourID string) ([]string, error)`; `handler.NewMeHandler(accounts, rbac, wallets, onboarding, tours *usecase.TourUsecase)`.

- [ ] **Step 1: Failing usecase tests** in `tour_usecase_test.go` (reuse `fakeAccountRepo`; add `tours map[uuid.UUID][]string` + `MarkTourSeen` that appends when absent, and `markErr error`):
  - `TestTourUsecase_MarkSeen_KnownID_ReturnsSeenList` → `MarkSeen(ctx, id, "main")` returns `[]string{"main"}`, nil.
  - `TestTourUsecase_MarkSeen_Twice_StoresOnce` → two calls with `"contracts"` → `[]string{"contracts"}`.
  - `TestTourUsecase_MarkSeen_UnknownID_ReturnsErrUnknownTour` → for `""`, `"MAIN"`, `"admin"`, `strings.Repeat("a", 200)`: `errors.Is(err, ErrUnknownTour)` and repo not called.
  - `TestTourUsecase_MarkSeen_RepoError_IsWrapped` → `markErr = errors.New("boom")` → `errors.Is(err, markErr)` and `strings.HasPrefix(err.Error(), "usecase.MarkTourSeen:")`.
- [ ] **Step 2:** `bash scripts/go-test.sh user-service ./internal/usecase -run TourUsecase` → FAIL (undefined `NewTourUsecase`).
- [ ] **Step 3:** migration, entity (`TourIDs` exactly the 9 ids), `Account.ToursSeen`, repo (add `tours_seen` last in `accountColumns`, scan into `a.ToursSeen`, set to `[]string{}` when nil), usecase (`slices.Contains(entity.TourIDs, id)`, no trimming/lowercasing — exact match only).
- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5: Failing handler tests** `me_tours_test.go` (own helper: DB from `TEST_DATABASE_URL`, falling back to `PROFILE_TEST_DATABASE_URL`, same skip/CI-fatal rule as `newOnboardingAccount`; cleanup deletes the account):
  - `TestMeHandler_Tours_Valid_Returns200WithList` → PUT `main` → 200, `data.tours_seen == ["main"]`.
  - `TestMeHandler_Tours_SamePutTwice_KeepsOneEntry` → PUT `main` twice → `["main"]`.
  - `TestMeHandler_Tours_UnknownID_Returns400` → PUT `nope` → 400, `error.code == "UNKNOWN_TOUR"`.
  - `TestMeHandler_Tours_NoAccount_Returns401` → no `X-Test-Account` → 401.
  - `TestMeHandler_Me_IncludesToursSeen` → fresh account `GET /me` → `data.account.tours_seen` is `[]` (JSON array, not null); after PUT `wallet` → `["wallet"]`.
- [ ] **Step 6:** route `r.Put("/me/tours/:id", requireAuth, rl(RouteLimit{"me-tours", 60, time.Hour}), h.markTourSeen)`; wire `usecase.NewTourUsecase(accountRepo)` in `main.go`; update the other constructor call sites.
- [ ] **Step 7:** `bash scripts/go-test.sh user-service ./... -cover` → all PASS, `internal/usecase` tour file covered ≥ 80%; `go vet ./...` (host, `export GOPATH="$USERPROFILE/go"`) clean.
- [ ] **Step 8:** commit `feat(user-service): remember which product tours an account has seen`. **STOP for owner approval.**

### Task 2: web — tour data and session state

**Files:**
- Create: `apps/web/lib/tours.ts`, `apps/web/lib/tours.test.ts`
- Modify: `apps/web/lib/session.ts` (`Session.toursSeen`, `MeResponse.account.tours_seen`, `loadMe`, new `markTourSeen`), `apps/web/lib/session.test.ts`

**Interfaces:**
- Consumes: Task 1 HTTP API.
- Produces:
  ```ts
  export type TourId = 'main' | 'manage-jobs' | 'ai-matching' | 'job-list' | 'my-proposals'
    | 'contracts' | 'messages' | 'wallet' | 'asset-marketplace';
  export type TourRole = 'client' | 'freelancer';
  export interface TourStep { target: string; title: [string, string]; body: [string, string] } // [VN, EN]
  export interface Tour { id: TourId; roles: TourRole[]; screens: string[]; title: [string, string]; steps: TourStep[] }
  export const TOUR_IDS: readonly TourId[];
  export const TOURS: Tour[];                       // this task: only `main`; Task 5 adds the 8 others
  export function tourById(id: TourId): Tour;
  export function tourForScreen(screen: string, role: TourRole): Tour | undefined;
  export function toursForRole(role: TourRole): Tour[];   // main first, then TOURS order
  export function nextVisibleStep(steps: TourStep[], from: number, dir: 1 | -1, isVisible: (target: string) => boolean): number; // first index i (from, from+dir, …) with isVisible(steps[i].target); -1 if none
  export function pickAutoTour(a: { screen: string; role: TourRole; seen: readonly string[] }): TourId | null; // 'main' if unseen; else the screen's tour if unseen; else null
  // session.ts
  Session.toursSeen: string[];
  export async function markTourSeen(id: TourId): Promise<void>;
  ```
- Main tour steps (targets): `sidebar`, `sidebar-assets`, `search`, `notifications`, `account-menu`, `help` — copy written here, VN + EN, 1–2 sentences each.

- [ ] **Step 1: Failing tests** `tours.test.ts`:
  - `TOUR_IDS` equals the 9 ids in spec order (pins parity with Go `entity.TourIDs`).
  - every `TOURS[i].id` is in `TOUR_IDS`, ids unique, every step has non-empty VN and EN title/body.
  - `nextVisibleStep(steps(a,b,c), 0, 1, t => t !== 'a') === 1`; from 2 dir -1 with only `a` visible → 0; none visible → -1; `from` out of range → -1.
  - `pickAutoTour({screen:'contracts', role:'client', seen:[]}) === 'main'`; with `seen:['main']` and a screen without tour → null; (screen-tour cases added in Task 5).
  - `toursForRole('client')[0].id === 'main'`.
- [ ] **Step 2: Failing tests** in `session.test.ts`: `loadMe` maps `tours_seen` (missing → `[]`); `markTourSeen('main')` sends `PUT /me/tours/main` and the session then has `'main'`; when the PUT rejects, the session still has `'main'` and the promise resolves (no throw); already seen → no request.
- [ ] **Step 3:** run both files → FAIL.
- [ ] **Step 4:** implement. `markTourSeen` emits the updated session first (optimistic), then PUTs; on error it only `console.warn`s (no token/PII in the message).
- [ ] **Step 5:** run → PASS; `typecheck` clean.
- [ ] **Step 6:** commit `feat(web): tour definitions and seen-tour session state`. **STOP for owner approval.**

### Task 3: web — TourOverlay and TourProvider

Invoke `frontend-design` and `impeccable` first.

**Files:**
- Create: `apps/web/app/components/tour/TourOverlay.tsx`, `TourOverlay.test.tsx`, `TourProvider.tsx`, `TourProvider.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`Tour`, `nextVisibleStep`, `pickAutoTour`, `tourById`, `tourForScreen`, `markTourSeen`, `useSession`).
- Produces:
  ```ts
  export function TourOverlay(p: { tour: Tour; lang: 'VN' | 'EN'; onClose: () => void }): JSX.Element | null;
  export function TourProvider(p: { role: TourRole; screen: string; lang: 'VN' | 'EN'; children: React.ReactNode }): JSX.Element;
  export function useTour(): { start: (id: TourId) => void; active: TourId | null };
  export function isTargetVisible(target: string): boolean; // [data-tour=target] exists and rect width*height > 0
  ```
- Overlay rules (spec §2): spotlight = fixed box at target rect + 8 px padding, `box-shadow: 0 0 0 9999px` dim; re-measure on `resize`/`scroll` (capture); `scrollIntoView({block:'center'})` on step change; popover below target, above if < 220 px space, bottom sheet under `640px`; text "n/m" counts visible steps only; buttons Quay lại/Back (hidden on first), Tiếp/Next, Xong/Done on last, Bỏ qua/Skip; Esc = skip, ArrowRight = next, ArrowLeft = back; `role="dialog" aria-modal="true" aria-labelledby`; focus via `useDialogFocus(ref, onClose)`; `useReducedMotion()` from `motion/react` → no transition. No visible step at mount or after a step change → `onClose()`.
- Provider rules: `setInterval(500)` while nothing active: candidate = pending manual id (expires 5000 ms after `start`) ?? `pickAutoTour(...)`; start it only if `!document.querySelector('[role="dialog"][aria-modal="true"]')` and some step target is visible. On close: if id not in `session.toursSeen` → `markTourSeen(id)` (guard so it runs once per open). When `screen` changes while a non-`main` tour is active → close without marking. No session → render children only.

- [ ] **Step 1: Failing tests** `TourOverlay.test.tsx` (stub `Element.prototype.getBoundingClientRect` to 100×40 for visible targets, 0×0 for hidden; stub `scrollIntoView`):
  - shows step 1 title in VN, "1/3"; Next → step 2; Back → step 1; on last step button reads "Xong", click → `onClose` once.
  - hidden middle target → counter "1/2", Next skips it.
  - all targets missing → `onClose` called, nothing rendered.
  - Esc → `onClose`; ArrowRight advances.
  - rerender with `lang="EN"` → same step, EN title (Review Focus 5).
  - double click on Done → `onClose` called once (Review Focus 3).
- [ ] **Step 2: Failing tests** `TourProvider.test.tsx` (fake timers, mock `session` module):
  - unseen main, visible `sidebar` target → after 500 ms overlay shows main tour.
  - a `[role=dialog][aria-modal=true]` element present → nothing starts; remove it → starts on next tick.
  - all main targets hidden → nothing starts, `markTourSeen` not called (Review Focus 1).
  - skip main → `markTourSeen('main')` once; already-seen tour replayed via `start` → `markTourSeen` not called.
  - screen tour active, `screen` prop changes → overlay gone, `markTourSeen` not called (Review Focus 2). (Use a test-local tour registered via a mocked `tours` module, since screen tours arrive in Task 5.)
  - `start('main')` with no visible target for 5 s → never opens.
- [ ] **Step 3:** run → FAIL. **Step 4:** implement. **Step 5:** run → PASS; `typecheck` + `lint` clean.
- [ ] **Step 6:** commit `feat(web): tour overlay and provider`. **STOP for owner approval.**

### Task 4: web — wire into the workspace (main tour, ? button, Settings)

Invoke `frontend-design` and `impeccable` first.

**Files:**
- Modify: `apps/web/app/components/workspace/DashboardView.tsx` (wrap the `WorkspaceShell` return in `<TourProvider role={userRole} screen={activeSidebar} lang={lang}>`; pass `onReplayTour` to `SettingsView`; asset group title gets `data-tour="sidebar-assets"`)
- Modify: `apps/web/app/components/workspace/WorkspaceShell.tsx:63` (`<aside data-tour="sidebar">`; let `ShellNavGroup` carry an optional `tourId` rendered as `data-tour` on the group title)
- Modify: `apps/web/app/components/workspace/DashboardHeader.tsx` (`data-tour="search"` on the search wrapper, `data-tour="notifications"` around `NotificationBell`, `data-tour="account-menu"` on the account button, new `data-tour="help"` ? button: `CircleHelp`, `aria-label` VN "Xem hướng dẫn trang này" / EN "Show this page's guide", onClick `start(tourForScreen(activeSidebar, role)?.id ?? 'main')` — destructure `activeSidebar` which the props already declare)
- Modify: `apps/web/app/components/shared/SettingsView.tsx` (new tab `'guide'`, label "Hướng dẫn sử dụng" / "Product tours"; props `role?: TourRole`, `onReplayTour?: (id: TourId) => void`; list `toursForRole(role)` with title, "Đã xem"/"Seen" badge from `useSession()?.toursSeen`, button "Xem lại"/"Replay")
- Tests: `DashboardHeader.test.tsx`, create `SettingsView.test.tsx`, `WorkspaceShell.test.tsx`

**Interfaces:**
- Consumes: Task 3 `TourProvider`, `useTour`; Task 2 `tourForScreen`, `toursForRole`.
- Produces: `onReplayTour(id)` in `DashboardView` = `const t = tourById(id); if (t.screens[0]) setActiveSidebar(t.screens[0]); start(id);` (the provider's 5 s pending window covers the screen render).
- `useTour()` outside a provider returns a no-op `start` so `DashboardHeader`/`SettingsView` still render in their existing tests and elsewhere.

- [ ] **Step 1: Failing tests:** header renders a button with the VN aria-label and clicking it calls `start('main')` on a screen without a tour (mock `useTour`); Settings `guide` tab lists `main` with a "Xem lại" button that calls `onReplayTour('main')` and shows "Đã xem" when the session has `main`; `WorkspaceShell` `<aside>` has `data-tour="sidebar"`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run all web tests → PASS; `typecheck`, `lint` clean.
- [ ] **Step 5: Manual check** (`run` skill or `make up` + `npm --prefix apps/web run dev`): new account → survey → profile dialog "Để sau" → main tour runs, Skip; reload → no tour; ? opens it; Settings → Product tours → Replay; dark theme readable; 375 px width: sidebar steps skipped, bottom sheet popover. Screenshots to the scratchpad, not the repo.
- [ ] **Step 6:** commit `feat(web): start the main tour after onboarding and replay it from ? and Settings`. **STOP for owner approval.**

### Task 5: web — the 8 screen tours

**Files:**
- Modify: `apps/web/lib/tours.ts` (+ 8 tours), `apps/web/lib/tours.test.ts`
- Modify (add `data-tour` only, no layout/behavior change) the component that renders each screen — find it from the `activeSidebar === '<id>'` branch in `DashboardView.tsx`:

| tour | roles | screens | targets (2–4 each) |
|---|---|---|---|
| manage-jobs | client | `manage-jobs`, `post-job` | `jobs-list`, `jobs-post`, `jobs-status`, `jobs-applicants` |
| ai-matching | client | `ai-matching` | `match-brief`, `match-results`, `match-invite` |
| job-list | freelancer | `job-list`, `job-recommendations` | `joblist-filters`, `joblist-card`, `joblist-apply` |
| my-proposals | freelancer | `my-proposals` | `proposals-list`, `proposals-status` |
| contracts | client, freelancer | `contracts`, `in-progress` | `contracts-list`, `contracts-nda`, `contracts-tasks` |
| messages | client, freelancer | `messages` | `chat-list`, `chat-compose`, `chat-call` |
| wallet | client, freelancer | `wallet` | `wallet-balance`, `wallet-vietqr`, `wallet-history` |
| asset-marketplace | client, freelancer | `asset-marketplace`, `asset-upload` | `market-search`, `market-card`, `market-cart`, `market-sell` |

A target that does not exist on that screen today is dropped from the table, not invented.

- [ ] **Step 1: Failing tests** in `tours.test.ts`: every screen id above appears in `DashboardView`'s sidebar ids (keep a literal list `SIDEBAR_IDS` in the test copied from `roleItems`/`assetItems`; failure means a renamed screen); no screen belongs to two tours; `tourForScreen('post-job','client')?.id === 'manage-jobs'`; `tourForScreen('ai-matching','freelancer') === undefined`; `pickAutoTour({screen:'wallet', role:'freelancer', seen:['main']}) === 'wallet'`; with `seen:['main','wallet']` → null; `toursForRole('client')` excludes `job-list`/`my-proposals`, `toursForRole('freelancer')` excludes `manage-jobs`/`ai-matching`.
- [ ] **Step 2:** run → FAIL. **Step 3:** add tours + `data-tour` attributes. **Step 4:** run all web tests → PASS; `typecheck`, `lint` clean.
- [ ] **Step 5: Manual check:** each of the 8 screens as the right role shows its tour once on first visit, with every step pointing at the right element (fix copy/targets here). Wallet copy mentions VietQR as the real payment path and crypto as Fuji demo.
- [ ] **Step 6:** commit `feat(web): product tours for jobs, matching, proposals, contracts, chat, wallet and marketplace`. **STOP for owner approval.**

### Task 6: E2E, ADR, docs

**Files:**
- Create: `apps/web/e2e/uat_web_tour.cjs` (same style and runner as `services/asset-service/test/e2e/uat_web_licenses.cjs`: `playwright-core` Chromium against the local stack, numbered PASS/FAIL lines, non-zero exit on failure)
- Create: `docs/decisions/051-guided-product-tour.md` (Status: Proposed; context, decision = spec "Quyết định đã chốt" + polling deviation, consequences incl. existing accounts see the main tour once)
- Modify: `CLAUDE.md` + `AGENTS.md` (copy): Web stack line gets "Guided tour tự viết (motion), trạng thái đã xem ở user-service `accounts.tours_seen` (ADR-051)"
- Run: `graphify update .`

- [ ] **Step 1:** write the E2E covering: new account → onboarding → profile "Để sau" → main tour visible, click through to "Xong" → reload: no overlay within 3 s → open Hợp đồng: contracts tour visible → Skip → ? button reopens it → Settings → Hướng dẫn sử dụng → Replay `wallet` lands on Ví and shows the wallet tour → `GET /me` `tours_seen` contains `main` and `contracts`.
- [ ] **Step 2:** run it on the local stack → all PASS (paste the PASS lines in the commit body).
- [ ] **Step 3:** ADR-051, CLAUDE.md/AGENTS.md line, `graphify update .`.
- [ ] **Step 4:** commits `test(web): drive the product tours in a real browser`, `docs: ADR-051 guided product tour`, `chore(graphify): update graph`. **STOP for owner approval** (then owner decides push/PR).
