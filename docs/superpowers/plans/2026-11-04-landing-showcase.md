# Landing Showcase

Goal: reproduce the supplied Showcase.png composition within Prova's existing landing section, using BackgroundShowcase.png as the scene background.

Scope: ShowcaseSection.tsx owns the heading and backdrop; NFT3DShowcase.tsx owns five illustrative asset covers, perspective stage and accessible controls; a scoped CSS module owns scene geometry. Keep existing Plus Jakarta Sans, cobalt tokens, VN/EN content, light/dark theme and motion/react. No new dependency or backend change.

Approach: CSS perspective and Motion springs create the reference's coverflow with a prominent central card and an elliptical glass plinth. This preserves native image rendering and button accessibility without a WebGL canvas. Pointer-driven tilt uses motion values. Dragging is horizontal with vertical page scrolling preserved; arrows, keyboard and direct selectors are equivalent alternatives. Autoplay advances every five seconds, pauses during mouse hover, keyboard focus, dragging and hidden browser tabs, and restarts its countdown after manual selection. No play/pause button per the user's explicit preference. No fabricated ownership proofs. Asset upload inspection: preview images are separate from source bundles; public marketplace covers use only approved images.

- [x] Add and run interaction tests before replacing the existing showcase.
- [x] Implement the reference composition, artwork and pointer interactions. User confirmed fixed illustrative assets.
- [x] Verify typecheck, scoped lint, interaction tests, runtime compilation and the Impeccable detector.
- [x] Update the AST knowledge graph. Record unavailable browser visual verification honestly.

Validation: Showcase navigation, wrapping, localization, keyboard selection, actual PointerEvent dragging, five-second autoplay, interaction pauses, countdown resets and tab visibility pass (8 tests); ClientLayout integration passes (22 tests). TypeScript and scoped ESLint pass. Landing route and all three WebP assets return HTTP 200. Impeccable detector returned no findings. Image generation prompts/origin are persisted in adjacent WebP JSON sidecars.

Visual review remains open: the browser tool reports no connected browsers/apps and cannot create an in-app browser. The independent Impeccable finish reviewer returned `recapture` for missing desktop/mobile captures; no visual-fidelity approval is claimed. Existing Prova DESIGN.md remains authoritative and unchanged.

User refinements: removed the two instruction/disclaimer lines and the ERC-721/DEMO labels from cards. For image fidelity, regenerated all three WebP files losslessly from the original PNGs without resizing (artworks 1254×1254; background 1672×941). Decoded RGBA SHA-256 hashes match each original. Both Next Image consumers use `unoptimized` to serve those exact files without another lossy encoding pass. Combined image payload is about 3.64 MB, accepted as the tradeoff for the user's explicit preference for preserving detail.
