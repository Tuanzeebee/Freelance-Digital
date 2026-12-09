# Polish log

## Round 1: three directions (25/11)
- dir-1 avalanche: footer overlapped row 3 → tighter title/rows; anchor icon read as a medical cross → Merkle-tree pixel shape.
- dir-1 cover: subtitle orphan "us." → wider measure.
- dir-2 cover: empty lower half of the headline frame → frame 560→500px.
- dir-3 avalanche: 360px number collided with the aside, comma descender cut the caption → 300px number, aside moved below, caption pushed down.
- lint: mono headers 20–22px raised to 24px; "A · B · C" joins rewritten as commas/sentences. compare --brand: three apart; ledger: no clash.

## Final deck, round 1 (25/11)
- S9 numbers rendered at 30px: `.li p` beat `.n` on specificity → `.li .n`.
- S6 "Live demo" ran into the red blocks → blocks moved to the right edge, title 300→270px.
- S2 copy was a flat grey square → same pattern as the original, in grey (a copy looks identical).

## Final deck, round 2
- Removed eyebrow labels above headings on S2, S3, S6 (craft-floor ban).
- S2 pixel pair overflowed the right edge → 46px cells, tighter gap.
- S5 "EIP-712" broke across lines → nowrap.
- Check script: every slide min text ≥24px (labels "verified/sender" 20px ≥16), nothing outside the stage.
- PDF: print rule forces .reveal/.blk visible; 11 pages verified (p7 rendered).

## Phase 4 update (25/11)
- New slide 8 "Agents pay per check" (x402): four steps left, real staging terminal run right, Snowtrace block card under it. Orphans "price."/"gas."/"Prova." removed by shorter copy; empty lower-right filled by the proof card.
- Next slide: x402 moved from roadmap to done; middle item "x402 everywhere" kept on one line so the three headings align.
- Check script: 12 slides, min text 24px (labels 20px), nothing outside the stage; PDF 12 pages.

## Event cover (25/11)
- Slide 1 = UNIHACK cover in the layout of the organiser's 16:9 sponsor card, scaled to 1920x1080, red staircase at 216px.
- Logos cut from the organiser's AVIF cards (Downloads/122-130.avif) into transparent PNGs by assets/brand/cut-logos.py (white marks: alpha from the darkest channel, so red blocks drop out; avalanche and team1 keep their red).
- First cut lost the red "1" in team1 → re-cut in red+white mode.
- Check: 13 slides, nothing outside the stage; PDF 13 pages.

## Story pass (25/11)
- Slide 3 now tells the Zalo-group story: "Scammed. Broken. No proof." The pair became Promised vs Delivered, the delivered grid with dashed missing cells (needed .copy i.n override, the grey fill beat .n).
- Script: story on slide 3, "why Avalanche" on slide 4, Avalanche callbacks on 2/8/13; slide 5 skipped by default (5:05).
