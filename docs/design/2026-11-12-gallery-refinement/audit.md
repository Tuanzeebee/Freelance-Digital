GATE: FAIL — 55 whole-page checks remain open (diagnostic round 1, development build).

## Scope and method

Refine the approved v4 hero's 3D composition/materials and place technology partners directly below it. Preserve product copy and business flows. Independent assessments: `gallery_design_audit` (visual, no detector input) and `gallery_technical_audit` (source/detector evidence). Baseline visual score 22/32; bounded manual technical score 16/20. These are not WCAG certification or a performance benchmark.

The actual Impeccable context command and detector were attempted. Both were unavailable because engine 0.1.5 is not installed and its default cache location is not writable. Source, DESIGN.md and actual screenshots were used per the plugin's documented fallback. No clean detector result or live overlay is claimed. Full technical baseline evidence is in `assessment-b.md`.

## Findings addressed

| Finding | Result |
| --- | --- |
| Cropped landscape thumbnails, little diagonal posture | Per-asset near-square proportions, screen-relative depth projection, authored Z rotation, inward front framing. |
| Flat cube and disconnected stage | Real glass volume; bevelled physical frames; bounded PMREM studio, reflection floor, contact shadows and light pool. |
| Mobile gallery too far below the copy | Compact beta/header, tighter legible supporting type, compact fan, one visible reset; 44px header touch controls. |
| Technologies after all marketing content | Hero → technologies → audience/value/journey, protected by regression test. |
| Clipped stage focus | Inset focus ring; keyboard arrows/Home and native vertical touch retained. |
| Partial-construction / first-draw failure | Allocations rolled back; static HTML remains until first successful GPU frame; draw failure returns to usable artwork. |
| Local compressed art required missing Sharp runtime | Existing WebP covers remain next/image elements, with unoptimized for these local files; no dependency added. |
| Stale nav highlight on returning to hero | Clear active section when it leaves the observed region; menu expanded states announced. |

## Automatic gate findings still open

The development gate reported 55 FAIL and 41 WARN. No findings were hidden and no kit files were modified. The page has not passed that gate.

- **Verified false positives:** shader-lint treated the entire Webpack JavaScript chunk as GLSL and flagged `__webpack_require__`, exports and import identifiers. These identifiers do not appear in the actual floor shader. Production browser QA separately watches actual WebGLProgram/shader compile errors.
- **Pinned brief / framework mismatches:** the gate requests removing the scroll-held hero, moving centered headings to the left, literal `.wrap` classes, and replacing the hydration-safe `section#prova-root`. Those changes conflict with the approved centered gallery, CSS Modules and the repository's explicit root requirement. Canvas/instruction rectangle overlap is intentional: the rendered objects leave the centered instruction area clear.
- **Existing page structure outside this refinement:** section rhythm, mixed heading sizes, preview-card row layout and action-family checks. These remain visible in the raw report rather than triggering an unrequested replacement of the approved lower landing.
- **Local environment:** the Privy embedded-wallet iframe was blocked by response policy. The API gateway on localhost:8080 is not running. No real authentication/payment completion was claimed; related component flows use the existing mocked tests.

The gate is a whole-page diagnostic, not a verdict that the narrowed 3D changes failed to render. It is not reported as PASS or OPEN. No waivers were added. Raw findings are archived alongside this file in `taste-report.json`.

## Verification

- 59 related Vitest tests pass: layout/model, gallery lifecycle and rollback, batched visibility events, header and existing authentication/onboarding navigation.
- TypeScript and changed-file ESLint pass. Production build succeeds.
- Three desktop/mobile visual rounds recorded in `polish-log.md`; final production browser behavior and rendered-pixel results pass in `production/report.json`: 1440/1024/768/390/320, native horizontal drag and vertical scroll, keyboard/reset, scroll/reversal, context recovery, reduced motion, fallback, VN/EN/theme/menu, and direct technology placement. No uncaught page or shader errors.
- Independent final visual review identified no remaining P1 issue within the hero scope. Mobile heading starts about 102px and gallery about 451px, compared with the incumbent's 197px/674px. Complete gallery, instructions and trust strip appear in the 900px capture.
- Question/three-direction gates skipped under the selected-direction iteration exception: the user explicitly requested fidelity to the already approved mockup.

## Run notes

Concrete target: `apps/web/app/components/landing/HeroSection.tsx` and its gallery renderer. Engine-backed slug/persistence/overlay unavailable; no live Impeccable server was started. Assessments were isolated. Visual capture used the taste skill scripts and their own Chrome profiles; functional regression uses the existing project Playwright script. Temporary inspection source was not retained. No source outside the frontend landing/header integration was changed by this refinement.
