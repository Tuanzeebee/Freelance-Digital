# Skill Proposals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a freelancer add a skill missing from the catalog. The skill shows on their profile as pending, matching ignores it, and an admin approves, merges or rejects it.

**Architecture:**
- Proposals are rows in the existing `skills` table with a `status` column, so `profile_skills` keeps one foreign key and nothing else changes shape.
- user-service owns everything: the proposal endpoint, the review endpoint (behind a new RBAC permission, the same pattern as KYC review) and the approved-only filtering of every matching and public read.
- The web adds an "Add new skill" path inside `ProfileSkillsEditor` and an admin tab modelled on `KycReviewView`.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate (user-service), Fiber proxy (api-gateway), Next.js 14 + TanStack Query + Vitest.

**Spec:** `docs/superpowers/specs/2026-11-16-skill-proposals-design.md`

## Global Constraints

- **Migration** `services/user-service/migrations/0018_skill_proposals.{up,down}.sql`:
  - Columns: `status` (`approved`, `pending` or `rejected`; default `approved`), `proposed_by`, `proposed_at`, `reviewed_by`, `reviewed_at`, `merged_into`.
  - Indexes on `(status, proposed_at)` and on `proposed_by`.
- **Name:** 2–40 runes after trim, inner whitespace collapsed. Allowed characters are letters, digits, space and `+ # . - /`.
- **Slug:** lower case, diacritics removed (`golang.org/x/text`, already in go.mod), `đ` becomes `d`, and every character other than `[a-z0-9+#]` dropped. So `React.js`, `ReactJS` and `react js` all become `reactjs`.
- **Category:** must be one of the categories currently in the approved catalog.
- **Limit:** at most 5 `pending` proposals per account. Over the limit the response is `429` with code `SKILL_PROPOSAL_LIMIT`.
- **Permission:** `SKILL_CATALOG_MANAGE_ALL`, named "Duyệt danh mục kỹ năng", granted to `ADMIN` and `SUPER_ADMIN`. Audit action `SKILL_REVIEW`.
- **Where pending skills show:** the own profile (`GET /profiles/me` and the owner's public view) shows pending skills with `status`.
- **Approved only:** `GET /skills`, public profiles seen by others, profile cards, `/internal/profile-skills`, `profile.match_card` and `profile.skills_updated` carry only `approved` skills.
- **Completeness (ADR-048 D8)** still counts pending skills.
- **Errors:** wrap every error with context (`fmt.Errorf("X: %w", err)`). Multi-step writes run in one transaction.
- **Responses:** use the standard envelope. A proposal that creates a skill returns `201`; one that resolves to an existing skill returns `200`.
- **Go tests** run in Docker (AppControl). Usecase coverage ≥ 80%. Test names `TestX_Scenario_Expected`.
- **Copy:** every visible web string in VN and EN. For UI tasks, invoke frontend-design and impeccable first.
- **Commits:** Conventional Commits, scope `user-service`, `api-gateway` or `web`.
- **Docs:** ADR-049 records the decision and supersedes the "no free text" line of migration 0005.

## Review Focus

1. **Two freelancers propose the same new name at the same moment:** both end up on one pending skill, and neither gets a 500 from the UNIQUE slug. → Task 2 test `TestProposeSkill_ConcurrentSameSlug_OneRow`.
2. **A proposal whose slug matches an inactive or rejected skill:** a rejected slug is not reopened as pending and an inactive one is not resurrected. Both are refused with `SKILL_UNKNOWN`. → Task 2 test.
3. **Merging into a skill the profile already has:** no duplicate-key error, and the profile keeps exactly one row of the target with its own level and years. → Task 4 test.
4. **Rejecting a skill that was a profile's only skill:** completeness flips to false and `profile.completeness` is emitted, so the billing bonus follows. → Task 4 test.
5. **A pending skill id from another user saved through `PUT /profiles/me/skills`:** allowed, because they share the proposal. A rejected id is refused. → Task 3 test.

---

## Phase 1: backend (user-service, api-gateway). Stop for owner approval after Task 4.

### Task 1: Schema and repository

**Files:**
- Create: `services/user-service/migrations/0018_skill_proposals.up.sql`, `.down.sql`
- Modify: `services/user-service/internal/entity/profile.go`. Add to `Skill`: `Status string`, `ProposedBy *uuid.UUID`, `ProposedAt *time.Time`. Add `Status string json:"status,omitempty"` to `ProfileSkill`. Add constants `SkillApproved`, `SkillPending`, `SkillRejected`.
- Modify: `services/user-service/internal/repository/skill_repository.go`
- Modify: `services/user-service/internal/usecase/skills_test.go` (the fake implements the new methods)
- Test: `services/user-service/internal/repository/skill_proposals_integration_test.go` (needs `TEST_DATABASE_URL`)

**Interfaces (Produces), on `SkillRepository`:**
```go
ListActive(ctx) ([]entity.Skill, error)                     // now: active AND approved
GetUsableByIDs(ctx, ids []uuid.UUID) ([]entity.Skill, error) // replaces GetActiveByIDs: active AND status IN (approved, pending)
FindBySlug(ctx, slug string) (*entity.Skill, error)          // any status; ErrNotFound
CreateProposal(ctx, s entity.Skill) (entity.Skill, error)    // INSERT ... ON CONFLICT (slug) DO NOTHING RETURNING; on conflict returns the existing row
CountPendingBy(ctx, account uuid.UUID) (int, error)
ListProposals(ctx, limit int) ([]entity.SkillProposal, error) // pending, oldest first, with UsedBy int
GetForUpdate(ctx, id uuid.UUID) (*entity.Skill, error)       // SELECT ... FOR UPDATE; ErrNotFound
SetReviewed(ctx, id uuid.UUID, status, name, category string, mergeInto *uuid.UUID, reviewer uuid.UUID, at time.Time) error
ProfilesUsing(ctx, id uuid.UUID) ([]uuid.UUID, error)
MoveProfileSkills(ctx, from, to uuid.UUID) error             // INSERT ... SELECT ... ON CONFLICT DO NOTHING, then DELETE from
DeleteProfileSkills(ctx, skillID uuid.UUID) error
```
- `ListByProfileIDs` also selects `s.status` into `ProfileSkill.Status`.
- `entity.SkillProposal`: `Skill` plus `UsedBy int` and `ProposerUsername string`, joined from `profiles`.

**Migration:**
- **Up:**
  - The columns from Global Constraints. `merged_into` references `skills(id)`; `proposed_by` and `reviewed_by` reference `accounts(id)`.
  - Both indexes.
  - View `admin_read.skill_proposals` (id, name, slug, category, status, proposed_by, proposed_at, used_by) with `GRANT SELECT ... TO admin_reader`, following migration 0017.
  - Permission seed, a copy of the 0014 block: module `ADMIN`, function `SKILL_REVIEW` on `POST /api/v1/admin/skills/:id/review`, permission `SKILL_CATALOG_MANAGE_ALL`, granted to roles `ADMIN` and `SUPER_ADMIN`.
- **Down:** reverses each step.

- [ ] **Step 1: Integration tests** in `skill_proposals_integration_test.go`:
  - `TestSkillRepo_CreateProposal_ConflictReturnsExisting`: create `reactjs` twice; same id both times, one row.
  - `TestSkillRepo_ListActive_HidesPending`: a pending row is absent from `ListActive`.
  - `TestSkillRepo_GetUsableByIDs_PendingYesRejectedNo`.
  - `TestSkillRepo_MoveProfileSkills_KeepsTargetRow`: profile has both A and B; moving A to B leaves one B row with B's level.
  - `TestSkillRepo_ListByProfileIDs_CarriesStatus`.
  - `TestMigration_SkillProposals_PermissionSeeded`: `SKILL_CATALOG_MANAGE_ALL` is linked to `ADMIN` and `SUPER_ADMIN`.
- [ ] **Step 2:** Start a throwaway Postgres 16. Run user-service migrations 0001–0017, then the tests. Expected: FAIL, unknown column / method.
- [ ] **Step 3:** Write the migration and the repository methods. Rename every `GetActiveByIDs` call (`grep -rn GetActiveByIDs services/user-service`). Update the fake in `skills_test.go`.
- [ ] **Step 4:** Migrate up, run the tests: PASS. Run down then up again: no error. Run `go test ./...` (unit): PASS.
- [ ] **Step 5:** Commit `feat(user-service): skills carry a review status (proposals schema)`.

### Task 2: Propose a skill (usecase + handler + gateway)

**Files:**
- Create: `services/user-service/internal/usecase/skill_proposal.go`, `skill_proposal_test.go`
- Modify: `services/user-service/internal/handler/profile_handler.go`. Add route `p.Post("/me/skills/proposals", requireIdentity, h.postSkillProposal)` next to `/me/skills`, and map the new errors at ~line 594.
- Test: `services/user-service/internal/handler/skill_proposal_handler_test.go`

**Interfaces (Produces):**
```go
var ErrSkillProposalLimit = errors.New("skill proposal limit")   // → 429 SKILL_PROPOSAL_LIMIT
func SkillSlug(name string) string
func CleanSkillName(name string) (string, error)                 // ErrValidation on bad input
func (u *ProfileUsecase) ProposeSkill(ctx context.Context, accountID uuid.UUID, roles []string, name, category string) (entity.Skill, bool /*created*/, error)
```
- **Behaviour:**
  - Freelancer only (`ErrFreelancerOnly`).
  - Clean the name. Check the category against `ListActive`.
  - `FindBySlug` finds an approved and active skill: return it, `created = false`.
  - It finds a pending skill: return that, `created = false`.
  - It finds a rejected or inactive skill: `ErrSkillUnknown`.
  - Otherwise `CountPendingBy >= 5` gives `ErrSkillProposalLimit`. Then `CreateProposal`; a conflict there means another user just created it, so return that row.
- **Handler:** body `{name, category}`. `201` when created, else `200`, with data `{id, name, category, status}`.
- **Gateway:** nothing new. `/profiles/me/*` is already proxied with auth (`proxy.go:127`).

- [ ] **Step 1: Unit tests** (fake repo):
  - `TestSkillSlug_FoldsVariants`: `React.js`, `ReactJS` and ` react  js ` all become `reactjs`; `Tiếng Việt` becomes `tiengviet`; `C#` becomes `c#`.
  - `TestCleanSkillName_Rejects`: `"a"`, 41 runes, `"<script>"`.
  - `TestProposeSkill_MatchesApproved_ReturnsIt`.
  - `TestProposeSkill_MatchesPending_SharesIt`.
  - `TestProposeSkill_RejectedSlug_Unknown` (Review Focus 2).
  - `TestProposeSkill_InactiveSlug_Unknown` (Review Focus 2).
  - `TestProposeSkill_SixthPending_Limit`.
  - `TestProposeSkill_UnknownCategory_Validation`.
  - `TestProposeSkill_Client_FreelancerOnly`.
  - `TestProposeSkill_ConcurrentSameSlug_OneRow` (Review Focus 1): the fake's `CreateProposal` returns the existing row on conflict; two goroutines get one id.
- [ ] **Step 2: Handler tests:** `TestPostSkillProposal_Created201`, `TestPostSkillProposal_Existing200`, `TestPostSkillProposal_Limit429`.
- [ ] **Step 3:** Run them. Expected: FAIL, undefined.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run tests: PASS. Commit `feat(user-service): propose a skill missing from the catalog`.

### Task 3: Approved-only reads, pending usable on the own profile

**Files:**
- Modify: `services/user-service/internal/usecase/profile_usecase.go`:
  - `SetSkills`: use `GetUsableByIDs`; the `skill_ids` in `profile.skills_updated` are approved only.
  - `GetPublic` (~line 435): approved only unless `owner`.
  - `GetCards` (~633): approved only.
  - `ListSkillsByProfiles` (~652): approved only.
- Modify: `services/user-service/internal/usecase/match_card.go:54`: approved names only.
- Test: `services/user-service/internal/usecase/skills_test.go`

**Interfaces (Produces):** `func approvedOnly(in []entity.ProfileSkill) []entity.ProfileSkill` in `skill_proposal.go`.

- [ ] **Step 1: Tests:**
  - `TestSetSkills_OthersPendingSkill_Allowed` (Review Focus 5).
  - `TestSetSkills_RejectedSkill_Unknown` (Review Focus 5).
  - `TestGetOwn_ShowsPendingWithStatus`.
  - `TestGetPublic_OtherViewer_HidesPending`.
  - `TestGetPublic_Owner_ShowsPending`.
  - `TestListSkillsByProfiles_HidesPending`.
  - `TestMatchCard_HidesPending`.
  - `TestSkillsUpdatedEvent_ApprovedIdsOnly`.
  - `TestCompleteness_PendingSkillCounts`.
- [ ] **Step 2:** Run: the new ones FAIL.
- [ ] **Step 3:** Implement `approvedOnly` and apply it at the listed call sites.
- [ ] **Step 4:** `go test ./...`: PASS. Commit `feat(user-service): pending skills stay out of matching and public reads`.

### Task 4: Admin review (usecase + handler + gateway + ADR)

**Files:**
- Create: `services/user-service/internal/usecase/skill_review.go`, `skill_review_test.go`
- Create: `services/user-service/internal/handler/skill_admin_handler.go`, `skill_admin_handler_test.go`
- Modify: `services/user-service/main.go`, next to the KYC block (~line 312). Wire it the same way:
  ```go
  requireSkillReview := middleware.RequirePermission("SKILL_CATALOG_MANAGE_ALL", middleware.RequirePermissionOptions{RBAC: rbacUC, Audit: auditWriter, Action: "SKILL_REVIEW"})
  handler.NewSkillAdminHandler(profileUC).Register(api, requireAuth, requireSkillReview)
  ```
- Modify: `services/api-gateway/internal/proxy/proxy.go:134`. Add `api.All("/admin/skills", ...)` and `api.All("/admin/skills/*", ...)` with the same `cfg.RequireAuth, perAccountLimit(120), user` as `/admin/kyc`, and document it in the comment block.
- Create: `docs/decisions/049-skill-proposals.md`. Also update the migration 0005 comment reference in `services/user-service/HANDOVER.md` if it lists catalog rules (grep first).

**Interfaces (Produces):**
```go
type SkillReview struct { Action string /* approve|reject|merge */; MergeInto *uuid.UUID; Name, Category string }
var ErrSkillNotPending = errors.New("skill not pending")   // → 409 SKILL_NOT_PENDING
func (u *ProfileUsecase) SkillProposals(ctx context.Context, limit int) ([]entity.SkillProposal, error)
func (u *ProfileUsecase) ReviewSkill(ctx context.Context, reviewer, id uuid.UUID, in SkillReview) error
```
- **Routes:** `GET /admin/skills/proposals?limit=50` returns `{pending: [...]}`. `POST /admin/skills/:id/review` takes `{action, merge_into?, name?, category?}` and returns `{status}`.
- **`ReviewSkill`**, in one transaction:
  - `GetForUpdate`; if it is not pending, `ErrSkillNotPending`. Take the affected profiles from `ProfilesUsing` before any change.
  - `approve`: optional new name through `CleanSkillName`. If the new slug clashes with another skill, `ErrValidation`. Then `SetReviewed(approved)`.
  - `merge`: the target must be approved and active, else `ErrSkillUnknown`. `MoveProfileSkills`, then `SetReviewed(rejected, mergeInto)`.
  - `reject`: `DeleteProfileSkills`, then `SetReviewed(rejected)`.
  - For each affected profile: emit `profile.skills_updated` and the match card, and recompute completeness through `emitCompleteness` with the before and after skill counts.

- [ ] **Step 1: Usecase tests:**
  - `TestReviewSkill_Approve_EmitsForUsers`.
  - `TestReviewSkill_ApproveRename_SlugClash_Validation`.
  - `TestReviewSkill_Merge_IntoSkillTheProfileHas_OneRow` (Review Focus 3).
  - `TestReviewSkill_Merge_TargetPending_Unknown`.
  - `TestReviewSkill_Reject_OnlySkill_CompletenessFalse` (Review Focus 4).
  - `TestReviewSkill_NotPending_Conflict`.
- [ ] **Step 2: Handler tests:**
  - `TestSkillAdmin_NoPermission_403`: register with a guard that rejects.
  - `TestSkillAdmin_Review_BadAction_400`.
  - `TestSkillAdmin_Queue_ListsPending`.
- [ ] **Step 3:** Run them: FAIL. Implement, then run: PASS.
- [ ] **Step 4:** Run gateway tests: `go test ./internal/proxy/` in services/api-gateway, then PASS.
- [ ] **Step 5:** Write ADR-049 (Proposed): context (the catalog only, no free text), decision (proposals plus admin review, status column, approved-only matching), consequences (5-pending limit, merge semantics, notifications deferred).
- [ ] **Step 6:** Run `go test ./...` in user-service and api-gateway in Docker, with `TEST_DATABASE_URL` for the integration tests. Expected: PASS. Commit `feat(user-service): admin reviews skill proposals` and `feat(api-gateway): route admin skill review`.
- [ ] **STOP:** owner approves Phase 1.

## Phase 2: web. Stop for owner approval after Task 6.

### Task 5: Add a new skill from the editor

**Files:**
- Create: `apps/web/lib/skillProposals.ts`, `apps/web/lib/skillProposals.test.ts`
- Modify: `apps/web/lib/profile.ts`. Add `status?: 'approved' | 'pending'` to the `MyProfile.skills` items.
- Modify: `apps/web/app/components/workspace/ProfileSkillsEditor.tsx`, `ProfileSkillsEditor.test.tsx`

**Interfaces (Produces):**
```ts
export interface ProposedSkill { id: string; name: string; category: string; status: 'approved' | 'pending' }
export function proposeSkill(name: string, category: string): Promise<ProposedSkill>  // POST /profiles/me/skills/proposals
export interface SkillProposal { id: string; name: string; slug: string; category: string; proposed_by: string; proposer_username: string; proposed_at: string; used_by: number }
export function skillProposals(): Promise<SkillProposal[]>                            // GET /admin/skills/proposals?limit=50 → .pending ?? []
export function reviewSkill(id: string, body: { action: 'approve' | 'reject' | 'merge'; merge_into?: string; name?: string; category?: string }): Promise<void>
```

- **Editor behaviour:**
  - When `query.trim()` folds (lower case, no diacritics) to something with no exact catalog name match, show a button under the search box: `Thêm kỹ năng mới: "X"` / `Add new skill: "X"`.
  - Clicking it shows a category `<select>` (categories from `lib/skillCategories`, default the current filter if one is set) and an "Add" / "Thêm" button.
  - On success the returned id joins `picked` (beginner, 0 years) and the name is kept in a local map so `nameOf` can show it. If `status === 'pending'` the row shows a badge "Chờ duyệt" / "Pending review".
  - Saved pending skills come back with `status: 'pending'` from `/profiles/me` and show the same badge.
  - Errors: `SKILL_PROPOSAL_LIMIT` shows the spec's copy, "Bạn đang có 5 kỹ năng chờ duyệt. Chờ admin duyệt bớt rồi thêm tiếp." Other errors go through `errorMessage`. The query text is kept.

- [ ] **Step 1: Tests:**
  - `TestSkillProposal_NoMatch_ShowsAddButton`.
  - `TestSkillProposal_ExactMatchIgnoringCase_NoAddButton`: `"figma"` with `Figma` in the catalog.
  - `TestSkillProposal_Add_PicksWithPendingBadge`: the POST body is `{name:'Tailwind CSS', category:'frontend'}`, and the PUT after Save includes the new id.
  - `TestSkillProposal_ServerReturnsApproved_NoBadge`.
  - `TestSkillProposal_Limit_ShowsMessageKeepsQuery`.
  - `TestSkillsEditor_SavedPending_ShowsBadge`.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run app/components/workspace/ProfileSkillsEditor.test.tsx lib/skillProposals.test.ts`: FAIL.
- [ ] **Step 3:** Implement (frontend-design + impeccable first).
- [ ] **Step 4:** Run: PASS. Commit `feat(web): add a skill missing from the catalog`.

### Task 6: Admin "Kỹ năng chờ duyệt" tab

**Files:**
- Create: `apps/web/app/components/admin/SkillProposalsView.tsx`, `SkillProposalsView.test.tsx`
- Modify: `apps/web/app/components/admin/AdminWorkspaceView.tsx`. At ~line 83, add `...(hasPermission(session, 'SKILL_CATALOG_MANAGE_ALL') ? [{ id: 'skill-proposals', label: t('Kỹ năng chờ duyệt', 'Skill proposals'), icon: Tags }] : [])`. At ~line 223, render the view.

**Interfaces:**
- Consumes: `skillProposals`, `reviewSkill` (Task 5).
- Uses the catalog `GET /skills` through the same query key as the editor, `['skills','catalog']`, for the merge target.

- **View:**
  - A table: name, category label, proposer `@username`, date (`formatDay`), "N hồ sơ" / "N profiles".
  - **Approve:** an inline edit of name and category, then "Duyệt".
  - **Merge:** a `SearchSelect` of approved skills, then "Gộp".
  - **Reject:** "Từ chối" with a confirm step.
  - After each action, invalidate the queue and the catalog. Show an empty state ("Không có kỹ năng chờ duyệt.") and a retry on error.
- [ ] **Step 1: Tests:**
  - `TestSkillProposals_ListsPending`.
  - `TestSkillProposals_ApproveWithRename_SendsBody`.
  - `TestSkillProposals_MergePicksTarget_SendsMergeInto`.
  - `TestSkillProposals_RejectNeedsConfirm`.
  - `TestSkillProposals_Empty`.
  - `TestAdminWorkspace_SkillTab_OnlyWithPermission`.
- [ ] **Step 2:** Run: FAIL. Implement (frontend-design + impeccable first). Run: PASS.
- [ ] **Step 3:** Run `npm run typecheck`, `npx eslint app lib components` (0 errors) and the full `npx vitest run`: PASS.
- [ ] **Step 4:** Run `graphify update .`. Commit `feat(web): admin reviews skill proposals` and the graphify chore.
- [ ] **STOP:** owner approves Phase 2, then does the manual check after `make up` + `make web`:
  - A freelancer adds "Tailwind CSS"; it shows as Chờ duyệt.
  - An admin approves it; the badge goes away and `GET /skills` lists it.
