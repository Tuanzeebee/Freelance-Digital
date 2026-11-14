# Assessment B — technical audit of the landing gallery

Date: 2026-11-12. Independent, read-only review of the existing implementation, before refinement. No application source was changed. Assessment A was not read.

Scope: `HeroSection.tsx`, `HeroGallery.tsx`, `hero-gallery-renderer.ts`, `hero-gallery-model.ts`, `hero.module.css`, `PartnersSection.tsx`, and the landing section order in `ClientLayout.tsx`.

## Implementation integrity verdict

**Coherent implementation, with changes required before the requested refinement is complete.** The gallery is real WebGL: one Three.js canvas contains rounded box meshes, separate front texture planes, a perspective camera, lights, and a rotating world group. Scroll and pointer input update the same scene rather than swapping screenshots. The fixed navy/cobalt world is an explicit exception in `apps/web/DESIGN.md`, so its scoped literal colors are not token violations.

The requested technology order has not been implemented: `ClientLayout.tsx:468–470` currently renders Hero → LandingContent → Partners. The requested order is Hero → Partners → LandingContent. There is also a clipped keyboard focus indicator and an exception-safety gap during renderer construction.

## Detector availability and evidence

The actual bundled detector was attempted once, with the required command:

```powershell
& 'C:/Users/nguye/.codex/plugins/cache/openai-curated-remote/impeccable/4.3.1/skills/impeccable/scripts/impeccable.cmd' detect --json apps/web/app/components/landing
```

Exit code: **1**. No JSON findings were produced. The launcher reported:

```text
impeccable: engine 0.1.5 is not installed; cannot create cache directory: "C:\Users\nguye\.impeccable\bin\0.1.5"
Engine 0.1.5 setup needs network access and write permission to "C:\Users\nguye\.impeccable\bin\0.1.5".
```

The engine was not installed and context loading was not rerun. **Detector findings and detector false positives are unavailable, not zero.** The findings below are manual source verification and screenshot inspection.

Read context: Impeccable `reference/audit.md`, `apps/web/AGENTS.md`, `apps/web/DESIGN.md`, and the approved landing specification. A Graphify query resolved the relevant gallery components; direct source inspection supplied current line-level evidence.

Inspected the existing production captures `desktop-1440.png` and `mobile-390.png` in the provided `landing-implementation/production` directory. No browser was launched, preserving the parent's single-browser verification workflow.

## Audit health score

These are bounded manual audit scores, not a complete WCAG conformance result or a measured frame-rate benchmark.

| Dimension | Score | Key evidence |
| --- | ---: | --- |
| Accessibility | 3/4 | Labeled controls and alternate content are present; the desktop stage focus outline is clipped. |
| Performance | 3/4 | Demand-driven RAF, DPR limits and normal disposal are present; partial construction does not roll back on error. |
| Responsive design | 3/4 | Separate compact scene, full-width mobile CTAs and native vertical scrolling are implemented; camera cropping varies with stage aspect. |
| Theming | 4/4 | Fixed dark hero and technology band follow the documented brand exception; styles remain scoped. |
| Implementation integrity | 3/4 | Real scene and reversible state are present; section order still contradicts the current request. |
| **Total** | **16/20** | **Good — address the identified gaps.** |

## Executive summary

Verified issues: **0 P0, 1 P1, 2 P2, 0 P3**.

1. Give the keyboard-focused gallery stage an inset indicator that survives clipping.
2. Render the technology section immediately after the hero.
3. Roll back allocated renderer resources if scene construction fails midway.

The depth/material and projection observations below inform refinement; they are explicitly separated from proven functional defects.

## Detailed findings

### [P1] The desktop gallery stage's focus indicator is clipped

- **Location:** `hero.module.css:2`, `:25`, `:51`; `HeroGallery.tsx:127–132`.
- **Category:** Accessibility.
- **Evidence:** The stage is focusable in WebGL mode and fills the gallery with `position:absolute; inset:0`. The gallery fills `.sticky`, which has `overflow:hidden`. `.stageInput` initially specifies an inset outline offset, but the later shared `:focus-visible` rule overrides it to `outline-offset:5px`. All four desktop outline edges consequently fall outside the clipped sticky surface.
- **Impact:** A keyboard user tabs to the interactive gallery and receives no visible indication of the focused stage, even though arrow and Home keys now act on it. The explicit rotation buttons do retain their own visible focus indicators.
- **Standard:** WCAG 2.4.7, Focus Visible (AA).
- **Recommendation:** Give the stage its own later `:focus-visible` rule using a negative outline offset or an inset ring; leave link/button focus indicators outside their individual bounds. Verify the stage itself as well as the three buttons in the parent's browser pass.
- **Suggested command:** `$impeccable harden`.

### [P2] Technologies still appear after all landing content

- **Location:** `apps/web/app/components/shared/ClientLayout.tsx:468–470`.
- **Category:** Implementation integrity / information order.
- **Evidence:** The JSX order is `<HeroSection />`, `<LandingContent />`, `<PartnersSection />`.
- **Impact:** The visitor must pass the entire value/process content before reaching the technology band. This does not satisfy the user's explicit request to place technologies directly after the hero.
- **Recommendation:** Move the existing `PartnersSection` invocation directly below `HeroSection`. Preserve its truthful wording and links; no new partner claims or badges are needed.
- **Suggested command:** `$impeccable layout`.

### [P2] Renderer construction has no rollback for partial failures

- **Location:** `hero-gallery-renderer.ts:10–44`, `:95–109`, `:144–154`; caller at `HeroGallery.tsx:89–94`.
- **Category:** Performance / resource integrity.
- **Evidence:** The WebGL renderer, shared geometry and materials are allocated before card construction. Card construction explicitly throws when a texture canvas cannot supply a 2D context. A later texture-painting exception can also escape. The cleanup method only becomes available after the complete function returns; assignment to `renderer.current` likewise occurs only after successful return. The caller's catch changes the visible mode but cannot dispose this partial instance.
- **Impact:** Fallback UI remains usable, but resources allocated before the exception are not explicitly released. A later breakpoint or preference change can retry construction and repeat these allocations on the same canvas. This is a code-confirmed exceptional path, not an observed GPU leak during ordinary rendering.
- **Recommendation:** Make construction transactional: register resources as they are allocated, dispose them in a construction catch, then rethrow for the existing HTML fallback. Keep `forceContextLoss` reserved for final unmount so breakpoint changes continue to reuse the canvas. A targeted failure-injection test is appropriate if this path is changed.
- **Suggested command:** `$impeccable harden`.

## Physical depth, materials and camera observations

These are synthesis inputs, not additional scored defects. The approved mockup remains the visual authority.

- **Depth is real, but the silhouette cues are conservative.** Cards use a `2.65 × 2.12 × 0.12` rounded box (`hero-gallery-renderer.ts:28`), so thickness is about 4.5% of width. Starting card yaw is only `0.12–0.20` radians, pitch is within `±0.05`, and every card has zero Z rotation (`hero-gallery-model.ts:10–23`, renderer `:138`). This explains why the supplied desktop capture reads primarily as upright rectangular tiles despite the genuine perspective scene. Matching a more oblique mockup can be achieved with stronger individual poses and a more readable bevel/edge; it does not require a different rendering stack.
- **Artwork fronts are deliberately unlit.** `MeshBasicMaterial` at renderer `:103` preserves texture colors. Lighting affects the metallic backs/rear plates, not the artwork. This is a valid construction, not evidence of fake 3D. To improve material depth, tune the visible shell/bevel and lighting instead of automatically making the artwork reflective.
- **Rear plates currently enter the central headline area.** Their positions at renderer `:115–120` explain the four flat rectangles visible behind the headline in the desktop capture. A protected central copy region, or less conspicuous rear poses, would improve legibility of the intended composition without removing spatial depth.
- **The camera does not fit every interactive bound.** A projection calculation using the current camera, poses, box dimensions and permitted yaw found the lower-left card's X bounds at approximately `−37..345px` in a `1440×878` stage at yaw 0, and `−99..343px` at yaw `+0.3`. At `1024×760`, the corresponding bounds are about `−18..246px` and `−41..250px`. These are conservative box-corner bounds; rounded corners reduce the extreme slightly. The supplied desktop screenshot confirms outer artwork and the left label are cropped. Outer artwork bleed can be intentional. Do not remove it merely to satisfy a generic fit rule; decide in synthesis whether labels and useful frame edges should stay inside a safe region during drag. The model test currently checks only numeric clamping, so its “content remains within its stage” wording does not establish projection containment.

## Positive findings to preserve

- Three.js is dynamically imported inside an effect, and the type import from its renderer module is erased. Reduced motion avoids renderer construction and uses complete HTML artwork.
- There is one canvas and one world group. Geometry, edge material and back material are shared across the five cards. Mobile/desktop DPR is capped at 1.5/1.75.
- RAF runs only when invalidated or while bounded rotation settles. Hidden/offscreen checks prevent drawing; there is no perpetual autoplay loop.
- Normal teardown disconnects observers, cancels RAF, removes listeners, disposes textures/materials/geometries and releases the context on final unmount. Async generation tokens reject stale initialization completions.
- Breakpoint/reduced-motion rebuilds dispose resources without deliberately losing the shared context. The current regression tests explicitly protect this behavior.
- Pointer intent, `touch-action:pan-y`, bounded yaw/pitch and the distinct compact scene preserve native vertical scrolling and avoid a scaled-down desktop composition.
- Arrow keys, Home and labeled 44×44px control buttons offer alternatives to dragging. Reset changes rotation without changing scroll progress.
- CTA anchors have real destinations and visible focus styles. Canvas failure leaves the hero copy and CTA layer intact.
- The technology section uses a real heading, named external links, keyboard focus styles, and 44px minimum link height.

## Verification performed and limits

Ran the two existing focused suites:

```text
npx vitest run app/components/landing/HeroGallery.test.tsx app/components/landing/hero-gallery-model.test.tsx
2 files passed; 7 tests passed.
```

Those suites cover model interpolation/reversal, compact pose differences, touch intent, yaw clamping, breakpoint disposal, context loss/restoration and reduced-motion mode switching. They mock the actual renderer and GSAP, so passing them does not demonstrate shader/GPU cleanup, browser focus visibility, actual touch scrolling, frame timing or scroll-linked rendering. No source edits, dependency installs, full rebuild or new browser session were performed in this assessment.

## Recommended actions

1. **[P1] `$impeccable harden`:** Restore the visible stage focus indicator and make renderer construction exception-safe.
2. **[P2] `$impeccable layout`:** Move the existing technology band immediately below the hero, then use the approved mockup to settle depth poses, center clearance and intentional edge cropping.
3. **`$impeccable polish`:** In the parent's bounded confirmation pass, verify desktop/mobile, keyboard focus, scroll reversal, reduced motion, failure fallback and breakpoint reconstruction together.

No broad redesign or dependency change is recommended by this assessment.
