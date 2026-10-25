# ADR-023: Complete own-profile data mapping

Date: 2026-10-25. Status: implemented for local validation.

## Requirement

Keep reputation and history visible. Reuse existing data structures instead of creating duplicate tables. Every own-profile field/action must use backend data, with an explicit empty state for a new account.

## Sources and API mapping

| UI | Existing database source | API / implementation |
|---|---|---|
| Name, username, bio, headline, country | profiles; accounts identity mirror | GET/PATCH /profiles/me (existing) |
| City/location, timezone, public contact email, GitHub, X, Telegram, portfolio URL | Missing fields added to profiles by 0010 | Same PATCH endpoint; validated fields, public email separate from login email |
| Avatar | profiles.avatar_url storage key; accounts.avatar_url resolved URL | Existing POST /profiles/me/avatar; real multipart upload, server image decoding |
| Skills | skills + profile_skills (existing) | Existing GET /skills and PUT /profiles/me/skills; catalog IDs, role rules and max 20 |
| Linked wallets | account_wallets (existing) | /me session data; overview count reads same table |
| 2FA | accounts.totp_enabled + totp_secrets (existing) | Existing 2FA UI/API; actual badge from overview |
| KYC | profiles.kyc_status + kyc_submissions (existing) | Existing GET/POST /profiles/me/kyc; no simulated approval |
| Rating / reviews | reviews + review_eligibility (existing) | Existing paged reviews API; hidden reviews excluded |
| Completed transactions | review_eligibility (existing event projection) | GET /profiles/me/overview; counts seller-side completed escrows, not unfinished job contracts |
| Escrow earnings | escrow.orders seller_net/currency; projected into existing review_eligibility | 0010 adds amount/currency/seller_net to the gate, not a second transaction table. escrow.completed now includes seller_net. Same-DB migration backfills known completed orders once. Runtime uses events only. |
| NFT ownership / portfolio | portfolio_items (existing) | Existing paged portfolio API; current ownership, listing and sale kinds remain distinct |
| Reputation / chart | Verified, visible reviews with their original eligibility gates | Derived in overview; no duplicate persisted reputation total |
| Activity history | audit_logs + reviews + review_eligibility (existing) | Own overview keyset cursor; audit triggers record profile edits and portfolio insert/delete atomically |

## Reputation policy (user-selected)

Only reviews whose reviewer/reviewee match a verified completed-escrow eligibility row count. Score is rounded average rating × 20 (0–100 scale; 1-star = 20, 5-star = 100). No reviews returns null and UI shows "Chưa đủ dữ liệu". Hidden reviews are excluded from both the current score and historical curve. The curve is a cumulative daily rating, at most 90 recent data points; the formula is displayed beside it. No "Top Rated" badge is inferred from the mere presence of a score.

## History and money rules

- Reuse audit_logs rather than adding an activity table. Backfill currently materialized portfolio items once; older ownership movements that were never stored cannot be reconstructed. All future insertions/deletions are audited in the originating transaction. Deleting a portfolio projection never erases its audit history.
- Never expose raw audit IPs, user agents, old/new personal values, OCR or KYC files through the overview. Only an allowlisted action, public item title, time and optional verified-chain transaction reference are returned.
- One overview SQL statement provides a coherent snapshot. Activities use `(timestamp, source-prefixed id)` cursors, 20 per page. Account comes exclusively from gateway-signed identity; no account-id query override is accepted.
- Monetary values remain integer decimal strings. Sum separately for each currency; AVAX_WEI is formatted with integer arithmetic. No conversion to USDC/ETH or float. Older completion events missing net amounts remain explicitly unknown, not counted as zero. Escrow earnings describe net earned value, not an immediately withdrawable wallet balance.
- Portfolio explorer links require a valid transaction hash and supported chain; no fabricated hash/NFT verification dialog.

## Boundaries

This maps the own-profile screens and reuses the public portfolio/review readers. It does not turn generic job templates into completed jobs, fabricate NFT certificates, or backfill pre-existing history that was never captured. Public candidate bookmarking and the old generic invitation mock are separate recruitment actions; their existing job-specific workflows are not replaced by profile statistics.

## Validation

Go usecase tests cover reputation, cursor validation, contact validation and monetary validation. PostgreSQL handler integration covers known/empty stats, signature requirements, account isolation, hidden reviews and history retained after an NFT leaves. Frontend tests cover empty-but-visible reputation/history, paginated real activity, exact money formatting, multipart upload and profile save behavior. Local migrations use golang-migrate.
