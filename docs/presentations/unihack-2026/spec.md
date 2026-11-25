# Spec: UNIHACK 2026 Final pitch deck (Prova)

- **Event:** UNIHACK (Team1 Vietnam × Avalanche), Final Demo Day, Mon 30/11/2026, Greenwich Vietnam HCMC. Live pitch + live demo + judge Q&A.
- **Judges:** Team1 Vietnam (Country Lead, DevRel), Herond Labs CEO, Greenwich Academic Head of IT, MEXC Ventures marketing, Julley Labs founder.
- **Scoring:** Technical 25 · Avalanche Integration 25 · Creativity 15 · Impact 15 · Pitch 10 · UI/UX & Demo 10.
- **Format:** 1920×1080 HTML deck, ~11 slides, ~5 min, speaker-led (low density). Slide text English; talk in Vietnamese.
- **Speaker:** Tuấn Nguyễn Đình, Developer, Đại học Duy Tân (DTU).
- **Look:** follow the UNIHACK lobby (team1vn.xyz): black/red, pixel blocks, mono uppercase, heavy italic display. Team1/Avalanche logos as text only.

## Core message
Prova lets Vietnamese freelancers prove they made a digital asset first, and lets anyone check it on Avalanche without trusting Prova. Avalanche is the trust layer; real money stays in VND via VietQR, as Vietnamese law requires.

## Outline (one role per slide)
1. **Cover** — PROVA. "Proof you made it first." Speaker, DTU, UNIHACK 2026 · Built on Avalanche.
2. **Problem** — Freelancers sell code and designs online; copies get resold; nobody can prove who made it first; buyers can't tell an original from a copy.
3. **Thesis** — "Avalanche is our trust layer, not our money layer."
4. **Solution** — Marketplace + AI originality check + on-chain proof of ownership.
5. **How it works** — Upload → AI similarity check (tree-sitter + winnowing) → registrar signs EIP-712 attestation → seller registers from own wallet on Fuji → ERC-721 minted to seller → anyone verifies at /verify.
6. **Live demo** — section marker.
7. **On Avalanche** — AssetRegistry v3 (ERC-721 "PROVA"), ProvaEscrow (testnet escrow), evidence anchors (Merkle roots of order histories). All verified on Snowtrace. ~183k gas per registration. Fuji 43113.
8. **Why it can ship in Vietnam** — Decree 52/2024: payment intermediaries need a licence → real money via VietQR in VND; Fuji holds proof only; crypto rail is a labelled testnet demo.
9. **Built for real** — 11 backend services (Go + Python), load test 500 concurrent users 0 errors, Android app in Google Play closed testing, MCP server (Claude/ChatGPT), 2,150 web tests, contract coverage 100%.
10. **Next** — mainnet when the law allows, x402 for matching and pricing, NFT metadata for marketplaces.

Added 25/11 after Phase 4: **Agents pay** (slide 9, after On Avalanche) — x402 v2, 0.01 USDC on Fuji per originality check, real staging run tx 0x9dbed420…5ab3 block 61604989, replay → 402 nonce_used.
11. **Close** — "Verify it yourself" provaspace.app/verify + thanks.

## Representative slides for the direction gate
Slide 1 (Cover) and Slide 7 (On Avalanche, the evidence page).

Added 25/11: **UNIHACK event cover** as slide 1 (layout of the organiser's 16:9 sponsor card): team1 Vietnam, UNIHACK, Final Demo Day, team PROVA + DTU, sponsor MEXC Ventures, partners, Avalanche, HCMC 2-30/11/2026. Logos cut from the organiser's cards into assets/brand/.
