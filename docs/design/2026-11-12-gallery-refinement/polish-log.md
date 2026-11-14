# Gallery refinement polish log

## Baseline

Reference and incumbent compared at 1440 desktop and 390 mobile. Most consequential differences: upper cards ~117px too low, front art clipped at viewport edges, no authored Z rotation, landscape rather than near-square front objects; flat cube and little material response; mobile gallery starts ~328px later than the normalized mockup. First fixes target those causes, not extra decoration.

Impeccable context/detector attempted; engine 0.1.5 absent. Two independent assessments used current source and the actual incumbent captures. No detector score was fabricated. Browser capture uses the taste skill's own script; Node 20 requires `--experimental-websocket`.

## Round 1 — actual desktop and mobile render

The near-square cards, diagonal posture and higher upper row now follow the reference. Mobile gallery appears around 480px instead of 674px, with one reset control. Three remaining high-impact issues: studio whites washed the rims/rear planes gray, the floor ignored its navy shader uniform because Reflector replaces it from constructor options, and the refracted cube was missing its back edges. Fixed the floor option, blue light/material balance and cube depth/opaque background pass. Reduced front widths/shifted inward to preserve the outer frame and raised the GLB panel to keep its label clear of the foreground artwork. Mobile support copy was tightened within the 14px readability floor.

## Round 2 and final polish

Verified the blue/navy floor, inward framing and readable GLB footer against the reference. Final adjustments retained the cyan frame hierarchy, increased the cube's three-quarter pitch so its top face is visible, kept rear edges visible through the volume and enlarged the contact-light footprint. Cards shrink before crossing into the ordered scroll row, avoiding bottom clipping during the transition. The stage's keyboard ring is inset; mobile keeps the reset and native horizontal/vertical touch split. Header menus now announce expanded state, its touch controls are 44px, and section highlighting clears when scrolling back to hero.

The renderer now stays on usable HTML artwork until a successful first draw, and rolls back on construction/draw failure. Local WebP previews bypass the missing Sharp optimizer rather than adding a dependency. All 58 related tests pass; test loading waits account for the cold dynamic onboarding import under a busy CPU Chrome.

## Final responsive regression

The combined scroll/resize QA exposed an intermittent first-frame stall after a breakpoint change. The observer consumed only the first event in a batch. A valid `[not intersecting, intersecting]` sequence reproduced a permanent render pause in a regression test; the callback now selects the newest matching event by timestamp. The inverse batch still pauses offscreen rendering. This follows the [IntersectionObserver delivery contract](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API#intersection_change_callbacks). QA also waits for actual first-paint readiness and settles scroll anchoring after changing viewport size. Temporary diagnosis source was removed.
