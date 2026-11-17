# Profile Levels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a three-step profile level with its reward, edit skill level and years with sliders, and let a freelancer fill a missing headline or skill inside the apply screen.

**Architecture:**
- Billing only changes the data: the Free profile bonus goes from 1 to 2. `EffectiveLimit` stays the same.
- The web computes the level from `GET /profiles/me`, in one pure helper. The profile card, the dashboard nudge and the apply check all read that helper.
- The apply check reuses the existing `updateMyProfile` and `ProfileSkillsEditor`, so the save paths stay the same.

**Tech Stack:** Go 1.26 + golang-migrate (billing-service), Next.js 14 + TypeScript + Tailwind, TanStack Query, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-16-profile-levels-design.md`

## Global Constraints

- L2 = bio, headline, ≥1 skill (ADR-048 D8, unchanged). Avatar and portfolio link are suggestions only.
- L3 = `kyc_status === 'approved'`, independent of L2.
- Free plan: `profile_bonus_slots = 2`, `kyc_bonus_slots = 2`, `project_limit = 3`, so the maximum is 7.
- Reward numbers come from `usePlans()` (the Free plan in the catalog) and are never hardcoded. Paid plans (`useBillingMe().plan !== 'free'`) show no reward text.
- Apply needs `headline.trim() !== ''` and ≥1 skill. The check is web-only.
- Years slider: `min=0 max=20 step=1`; at 20 it shows "20+ năm" / "20+ yrs". A stored value > 20 is kept until the slider moves. Backend max stays 50.
- Level slider: `min=0 max=2 step=1` → beginner / intermediate / expert; `aria-valuetext` = level name.
- No new dependencies; native `<input type="range">` with `accent-color` from `brand-cobalt`.
- Every visible string comes in VN and EN through the existing `lang` prop.
- Test names: `TestX_Scenario_Expected`. Commits: Conventional Commits, scope `web` or `billing-service`.
- UI work: invoke the frontend-design and impeccable skills before writing the components (owner rule).
- After the last task: `graphify update .`.

## Review Focus

1. **Profile still loading or failed** (`useMyProfile` pending or error): the apply check must not flash the "Bổ sung hồ sơ" block or disable Submit. While loading, Submit behaves as today. → test in Task 5.
2. **Headline only whitespace** (`"   "`): counts as missing for both L2 and apply. → test in Tasks 2 and 5.
3. **Plans catalog fails to load:** the card still shows the level and the missing items, with no reward line, and nothing crashes. → test in Task 3.
4. **Skill saved with years > 20 from an older client:** opening the editor must not rewrite it to 20 on save unless the slider moved. → test in Task 4.
5. **Level rises because a background refetch landed, not a save:** the "Đã lên Level 2" toast fires once per rise, never on first load. → test in Task 3.

---

### Task 1: Free profile bonus +2 (billing-service)

**Files:**
- Create: `services/billing-service/migrations/0006_profile_bonus_2.up.sql`, `0006_profile_bonus_2.down.sql`
- Modify: `services/billing-service/internal/usecase/rules_test.go:51` and the Free limit tests that follow it
- Modify: `docs/decisions/048-subscription-ai-credits.md:19` (D4) and `:86` (comment)

**Interfaces:** Produces: `GET /billing/plans` returns `profile_bonus_slots: 2` for `free`.

- [ ] **Step 1:** In `rules_test.go`, set `freePlan.ProfileBonusSlots: 2`. Rename and update the tests:
  - `TestEffectiveLimit_FreeKYCAndProfile_6` → `_7`, expecting 7.
  - Add `TestEffectiveLimit_FreeProfileOnly_5`: `ProfileComplete: true` gives 5.
  - Leave the KYC-only test (5) and the no-bonus test (3) unchanged.
- [ ] **Step 2:** Run the tests in Docker, since AppControl blocks a native `go test`:
  `docker run --rm -v "$PWD/services/billing-service":/src -w /src golang:1.26-alpine go test ./internal/usecase/ -run TestEffectiveLimit`
  Expected: PASS. The rule reads the plan value, so only the fixture changed. This test pins the new numbers.
- [ ] **Step 3:** Write the migration:
  - Up: `UPDATE billing.plans SET profile_bonus_slots = 2 WHERE code = 'free';`
  - Down: the same statement with `1`.
- [ ] **Step 4:** Update ADR-048:
  - D4 becomes "Free: 3 + 2 (KYC) + 2 (Profile) = tối đa 7".
  - The schema comment becomes `-- free: 2`.
  - Add one line "Sửa 16/11/2026: thưởng hồ sơ 1 → 2 (cấp hồ sơ L2)".
- [ ] **Step 5:** Check the migration runs both ways: `make migrate-up`, then run the down migration for billing and up again. Expected: no error; `SELECT profile_bonus_slots FROM billing.plans WHERE code='free'` = 2.
- [ ] **Step 6:** Commit `feat(billing-service): Free profile bonus is 2 slots`.

### Task 2: Level helper (web)

**Files:**
- Create: `apps/web/lib/profileLevel.ts`, `apps/web/lib/profileLevel.test.ts`

**Interfaces:**
- Consumes: `MyProfile` from `apps/web/lib/profile.ts`.
- Produces:
  ```ts
  export type L2Item = 'headline' | 'bio' | 'skills';
  export type Suggestion = 'avatar' | 'portfolio' | 'social';
  export interface ProfileLevel { level: 1 | 2 | 3; l2Done: boolean; kyc: boolean; l2Missing: L2Item[]; suggestions: Suggestion[] }
  export function profileLevel(p: MyProfile): ProfileLevel;
  export function applyMissing(p: MyProfile): ('headline' | 'skills')[];
  ```

- [ ] **Step 1: Tests** (`profileLevel.test.ts`):
  - `TestProfileLevel_Empty_L1MissingAll`: `{}` → level 1, `l2Missing` = `['headline','bio','skills']`, `suggestions` = `['avatar','portfolio','social']`.
  - `TestProfileLevel_Complete_L2`: headline + bio + one skill → level 2, `l2Missing` = `[]`.
  - `TestProfileLevel_KycWithoutL2_L3AndStillMissing`: `kyc_status: 'approved'`, no bio → level 3, `l2Done` false, `l2Missing` contains `'bio'`.
  - `TestProfileLevel_WhitespaceHeadline_Missing`: `headline: '   '` → `'headline'` is missing.
  - `TestProfileLevel_AnySocial_NoSocialSuggestion`: `github: 'x'` → `suggestions` has no `'social'`.
  - `TestApplyMissing_HeadlineAndSkill`: `{bio:'b'}` → `['headline','skills']`; headline + skill → `[]`.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run lib/profileLevel.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the helper.
  - A skill counts when it has a `skill_id` or a `name`.
  - Social means `github`, `twitter` or `telegram` is non-empty after trimming.
  - Level is 3 if KYC is approved, else 2 if L2 is done, else 1.
- [ ] **Step 4:** Run the test again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): profile level helper`.

### Task 3: Profile level card and dashboard nudge

Invoke frontend-design + impeccable before Step 3.

**Files:**
- Create: `apps/web/app/components/workspace/ProfileLevelCard.tsx`, `ProfileLevelCard.test.tsx`
- Modify: `apps/web/app/components/workspace/ProfileView.tsx`, at the overview tab around line 815, own profile only (`!isClientViewing`)
- Modify: `apps/web/app/components/workspace/DashboardView.tsx`, at the top of the `job-recommendations` (~665) and `spending` (~1155) screens

**Interfaces:**
- Consumes: `profileLevel` (Task 2), `useMyProfile`, `usePlans`, `useBillingMe`.
- Produces:
  ```ts
  export default function ProfileLevelCard(props: { lang: 'VN' | 'EN'; onGo: (item: L2Item | 'kyc' | Suggestion) => void; onLevelUp?: (level: 2 | 3) => void }): JSX.Element | null;
  export function ProfileLevelNudge(props: { lang: 'VN' | 'EN'; onOpen: () => void }): JSX.Element | null;
  ```

- [ ] **Step 1: Tests** (mock `useMyProfile`, `usePlans`, `useBillingMe`):
  - `TestProfileLevelCard_L1_ShowsMissingWithReward`: Free plan with bonus 2 shows the text "+2" and buttons for headline, bio and skills. Clicking "bio" calls `onGo('bio')`.
  - `TestProfileLevelCard_KycWithoutL2_ShowsL3AndL2Hint`: shows level 3 and still lists the missing L2 items.
  - `TestProfileLevelCard_PaidPlan_NoRewardText`: `plan: 'plus'` → no "+2" text.
  - `TestProfileLevelCard_PlansError_StillShowsLevel` (Review Focus 3): the level is shown and the reward text is not.
  - `TestProfileLevelCard_LevelRise_CallsOnLevelUpOnce` (Review Focus 5):
    - First render is L1 and `onLevelUp` is not called.
    - Rerender with L2 data → called once with 2.
    - Rerender again with the same data → still once.
  - `TestProfileLevelNudge_Dismiss_HiddenFor7Days`: click dismiss → the nudge is gone. Rendering again with a time less than 7 days later stays hidden. Use `vi.setSystemTime`.
  - `TestProfileLevelNudge_L2Done_RendersNothing`.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run app/components/workspace/ProfileLevelCard.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement the card.**
  - Three steps L1, L2, L3, with the current one highlighted.
  - "Còn N mục nữa là +X dự án/job", where X is the Free plan's `profile_bonus_slots`. The KYC step shows `kyc_bonus_slots`.
  - Below that, the missing items as buttons, then "Gợi ý thêm" for the suggestions, with no reward on them.
  - Return `null` while the profile is pending.
  - Track the previous level in a `useRef`, starting at `null`. The first render with data only sets it.
- [ ] **Step 4: Implement the nudge.**
  - It renders only when L2 is not done.
  - One line plus a "Hoàn thiện hồ sơ" button (`onOpen`) and a dismiss button.
  - The dismiss time goes in `localStorage` key `prova:profile-nudge-dismissed`, wrapped in try/catch. While it is less than 7 days old the nudge stays hidden.
- [ ] **Step 5: Wire it up.**
  - In `ProfileView`, render `<ProfileLevelCard>` at the top of the overview tab when the user views their own profile.
  - `onGo` maps items to tabs:
    - `headline` → `setActiveTab('edit')`, then focus the existing input `#profile-edit-role` (the headline field).
    - `bio` → `setActiveTab('edit')`, then focus `#profile-edit-bio`.
    - `avatar`, `portfolio`, `social` → `setActiveTab('edit')` only.
    - `skills` → `'skills'`.
    - `kyc` → `'kyc'`.
  - `onLevelUp` → `showToast(...)` with "Đã lên Level 2, +X lượt đăng dự án/job" (VN) or "You reached Level 2, +X project/job places" (EN), and the same for Level 3.
  - In `DashboardView`, render `<ProfileLevelNudge onOpen={() => setActiveSidebar('profile')} />` above the two screens.
- [ ] **Step 6:** Run the card tests, plus `ProfileForms.test.tsx`, `MyProfileView.test.tsx` and `DashboardView.test.tsx`. Expected: PASS. If the existing DashboardView tests now see an unmocked query, mock `ProfileLevelNudge` to `null` in that file.
- [ ] **Step 7:** Commit `feat(web): profile level card and dashboard nudge`.

### Task 4: Skill sliders

Invoke frontend-design + impeccable before Step 3.

**Files:**
- Modify: `apps/web/app/components/workspace/ProfileSkillsEditor.tsx`, the selected-skill row at ~lines 155–170
- Test: `apps/web/app/components/workspace/ProfileSkillsEditor.test.tsx`

**Interfaces:** Produces: `ProfileSkillsEditor` gains an optional prop `compact?: boolean`, used by Task 5:
- It hides the header card's description text.
- The two-column grid becomes one column.
- The catalog list gets a max height with scroll.

- [ ] **Step 1: Tests:**
  - `TestSkillSliders_ArrowRight_RaisesLevel`: select a skill, focus the level slider labelled "<name>: cấp độ", fire `change` to 1 → `aria-valuetext` = "Trung cấp". Save sends `level: 'intermediate'`.
  - `TestSkillSliders_YearsAtMax_Shows20Plus`: change the years slider to 20 → the text "20+ năm" is visible.
  - `TestSkillSliders_OldYearsAbove20_KeptOnSave` (Review Focus 4): the profile has `years: 35`. Move only the level slider and save → the body has `years: 35`, and the years label shows "20+ năm".
  - Update the existing tests that typed into the number input so they use the slider.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run app/components/workspace/ProfileSkillsEditor.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Replace the `<select>` and the number input with two range inputs.**
  - Level: index of `LEVELS`, with the three level names as tick labels below the slider.
  - Years: `value={Math.min(p.years, 20)}`. `onChange` writes the slider value. The label shows `p.years >= 20 ? '20+' : p.years`.
  - Keep the existing `aria-label`s. Add `aria-valuetext`.
  - Add `compact` as described in Interfaces.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): skill level and years as sliders`.

### Task 5: Profile check on Apply Now

Invoke frontend-design + impeccable before Step 3.

**Files:**
- Modify: `apps/web/app/components/freelancer/FreelancerApplyJobView.tsx`, the form around lines 326–346
- Test: `apps/web/app/components/freelancer/FreelancerApplyJobView.test.tsx`

**Interfaces:**
- Consumes: `applyMissing` (Task 2), `updateMyProfile`, `MY_PROFILE_KEY`, `ProfileSkillsEditor` with `compact` (Task 4).
- Note: this reuses `ProfileSkillsEditor` instead of extracting a new `SkillPicker` (spec §4). It saves through the same path with less code.

- [ ] **Step 1: Tests:**
  - `TestApplyCheck_MissingHeadline_ShowsBlockAndDisablesSubmit`: the profile has no headline → the region "Bổ sung hồ sơ" is shown, Submit is disabled, and the reason text is shown.
  - `TestApplyCheck_SaveHeadline_EnablesSubmitAndKeepsLetter`:
    - Type a cover letter.
    - Type a headline and click "Lưu và tiếp tục".
    - Expect `updateMyProfile` to be called with `{headline}`.
    - Refetch returns a complete profile → Submit is enabled and the letter text is unchanged.
  - `TestApplyCheck_WhitespaceHeadline_StillMissing` (Review Focus 2).
  - `TestApplyCheck_SaveFails_ShowsErrorKeepsInput`: the PATCH rejects → an alert is shown inside the block and the headline value is kept.
  - `TestApplyCheck_ProfileLoadingOrError_NoBlock` (Review Focus 1): pending → no block and Submit enabled; error → no block.
  - `TestApplyCheck_Complete_NoBlock`.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run app/components/freelancer/FreelancerApplyJobView.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `const missing = me ? applyMissing(me) : []`. Only compute it when `profile.data` exists.
  - When `missing.length`, render a section above the form with `aria-labelledby` pointing to the heading "Bổ sung hồ sơ" / "Complete your profile". It holds:
    - If the headline is missing: an input (max 120 characters, the field's existing limit in the edit form) and a "Lưu và tiếp tục" button. Saving calls `updateMyProfile({ headline })` and then `invalidateQueries({ queryKey: MY_PROFILE_KEY })`.
    - If the skills are missing: `<ProfileSkillsEditor lang compact />`, which saves itself.
  - Disable Submit while `missing.length`. Next to it, show a reason with a link that scrolls to and focuses the block.
  - `handleApply` also returns early while `missing.length`.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): fill a missing headline or skill inside the apply screen`.

### Task 6: Full check

- [ ] **Step 1:** Run `cd apps/web && npm run typecheck`, then `npm run lint`. Expected: no errors.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run app/components/workspace app/components/freelancer app/components/billing lib`. Expected: all PASS.
- [ ] **Step 3:** Run `graphify update .` and commit `chore(graphify): update graph`.
- [ ] **Step 4:** Manual check after `make web`, Privy login with a real email:
  - The card shows L1 on a new account.
  - Filling bio, headline and a skill shows the toast, and `/billing/me` `project_limit` goes from 3 to 5.
  - Apply with an empty headline opens the block, and saving it enables Submit.
