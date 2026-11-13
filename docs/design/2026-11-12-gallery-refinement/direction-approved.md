# Approved direction — gallery fidelity refinement

User request: “cải thiện phần Three.js 3D thật sao cho tưởng tự tỷ lệ 1:1 với ảnh mockup” and “Công nghệ nền tảng nên nằm dưới herosection”.

This is an iteration of the already selected v4 Spatial Asset Gallery, not a new visual direction. Huashu's same-project/selected-direction exception applies. Do not reopen three alternatives. Preserve Prova's copy, brand, authentication and business logic.

Reference: `prova-landing-review-v4/01-hero-audience-and-actions.png` (1585×992) and `03-mobile-hero-audience-and-actions.png` (946×1663) in this chat's visualization folder. Match the framing, diagonal posture, substantial card proportions and glass/light hierarchy. Keep mobile controls at least 44px even where the raster reference is smaller.

Implementation: one Three.js scene with bevelled frames, studio environment reflections, a real glass cube mesh, a grounded floor, responsive screen-space anchors and GSAP scroll state. Reuse the two existing blue artworks. No dependencies or backend changes needed.
