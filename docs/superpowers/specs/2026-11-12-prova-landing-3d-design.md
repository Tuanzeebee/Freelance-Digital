# Prova interactive landing — approved design

Approved by the owner: “Ok chốt thiết kế tiến hành viết và sửa code nhé. theo yêu cầu có đầy đủ 3d tương tác nhé.” The owner separately approved adding `three` and `@types/three`.

The approved v4 composition is the dark Spatial Asset Gallery hero followed by light audience/value sections, a navy four-step process, a closing journey section, technologies and footer. Preserve the real folded P mark, Plus Jakarta Sans, cobalt/navy palette, Vietnamese and English. Hero copy: “Thuê freelancer. Mua bán tài sản số.” Primary CTA: “Khám phá Marketplace”; secondary: “Tìm freelancer”; project CTA: “Đăng dự án”.

Audiences: freelancers selling Assets/accepting projects; clients buying/hiring; businesses and studios managing projects/contracts/delivery. Values: Digital Asset Marketplace, AI-powered Freelancer Matching, NFT Ownership & Verification, Smart Contract & Transaction Transparency, Secure Digital Asset Delivery. Existing illustrative assets, never fake prices, scores, reviews, hashes or certifications.

Implement real Three.js meshes/textures in one lazily loaded WebGL canvas. Pointer drag rotates with bounded momentum; horizontal touch rotates, vertical touch retains native page scrolling. Keyboard arrows rotate; Home/reset restores rotation without resetting scroll. GSAP ScrollTrigger scrubs spatial placement into an ordered gallery within a bounded hero scene; scrolling backwards reverses it. No continuous autoplay. Mobile uses a separate compact layout. Reduced motion has static fully visible artwork; WebGL failure/context loss uses a usable HTML fallback. Release observers, listeners, RAF, GSAP and GPU resources on unmount; stop rendering while hidden/offscreen; cap DPR.

Keep existing session restoration, onboarding, workspace redirects and authorization. Landing actions use existing views/tabs; preserve intended destination through sign-in/onboarding without assigning account permissions. Crypto remains optional Fuji demo, VietQR in test mode. No backend, contract or payment behavior changes.

Verification: interaction/layout math and component navigation tests, existing auth regression tests, typecheck, changed-file lint, full web Vitest suite, production build, desktop/mobile browser inspection including dragging, scroll reversal, keyboard, reduced motion and fallback. Update graphify AST after changes. Existing unrelated mobile planning/cache changes are out of scope.
