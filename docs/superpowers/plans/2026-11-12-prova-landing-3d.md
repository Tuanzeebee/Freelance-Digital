# Prova interactive landing implementation plan

**Goal:** Ship the approved v4 landing with real interactive 3D and working existing user journeys.

**Architecture:** One lazy Three.js renderer behind an accessible React gallery controller; GSAP drives a pure gallery layout model. Landing content is separate from the existing session/router shell.

**Tech Stack:** Next.js 14, React 18, TypeScript, CSS Modules, Three.js, existing GSAP and lucide-react.

**Spec:** `docs/superpowers/specs/2026-11-12-prova-landing-3d-design.md`

## Global constraints

No backend/payment/auth-permission changes. Only approved dependencies `three` and `@types/three`. Keep Vietnamese/English, current brand/font and beta/testnet labels. User already approved design and immediate implementation; proceed in this checkout, preserving unrelated edits.

## Review focus

- Signed-out CTA intent survives login and first-time onboarding.
- Existing users never get a role they do not own.
- Vertical mobile gestures remain native scrolling.
- GPU failure/reduced motion still show complete content and actions.
- Navigation/unmount does not leak animation or GPU resources.

## Tasks

- [x] 1. Write/run failing interaction-model and landing-action tests; add only the approved dependencies.
- [x] 2. Implement accessible Three.js/GSAP hero, compact layout, fallback and cleanup; pass focused tests.
- [x] 3. Implement audience, five product values, four steps and closing journey sections with bilingual copy and action tests.
- [x] 4. Integrate existing router/auth intent and landing header/footer; pass auth regressions.
- [x] 5. Run typecheck, changed-file lint, full web tests/build; inspect desktop/mobile and real 3D behavior; fix findings, update design docs and graphify.

Native implementation with independent landing-content work delegated per dispatching-parallel-agents skill. Final review covers the integrated result. No commit, merge or deployment requested.

## Verification outcome

- TypeScript, changed-file ESLint, `git diff --check`, and `npm run build`: pass.
- Landing/model/gallery/header/ClientLayout coverage: all 54 tests pass, including full-page OAuth, onboarding persona destinations, cancelling/signing out, role restrictions and WebGL/media lifecycle.
- Final full web run: 132 files / 1,440 tests pass; one existing Admin pagination test fails (`EntityListView.test.tsx`, `TestEntityList_NextPage_Offset50`). Reproduces in isolation. Its component/test are unchanged in this task; the initial 300 ms search debounce resets pagination while the test moves to page 2. The earlier full run passed 1,432 tests before the additional regressions were added. The final full suite is therefore **not green**; no unrelated Admin changes were made.
- Production browser QA: 1440, 1024, 768, 390 and 320 px; one H1 and no horizontal overflow. Actual rendered pixels change with drag, keyboard/reset and scroll/reversal. Native touch rotates horizontally and scrolls vertically. Context loss/restoration, reduced motion, WebGL fallback, VN/EN, theme and mobile menu pass; no uncaught page errors. Mobile capture also checks actual bright artwork pixels rather than DOM readiness alone.
- Reviewed actual desktop and mobile production screenshots. Native mobile first load and resize also checked independently after a delayed GPU frame was seen during combined build/test/graph extraction load.
- Independent review findings resolved; final re-review found no important remaining issue.
- `graphify update .`: completed without LLM calls (25,546 nodes / 73,967 edges). Extractor reported existing mobile Gradle syntax/metadata warnings.

Reproduce browser checks from `apps/web`: start the production build at port 3100, then `node scripts/check-landing.mjs`. Set `BROWSER_PATH` if Chromium is installed elsewhere; `LANDING_REVIEW_DIR` selects the screenshot/report output directory. This uses the existing root `playwright-core` dependency.
