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

## Preserve the profile interface

The own-profile screen retains the original hero, icon tabs, four setup cards, four statistics cards, featured skills, reputation and activity layout. Connecting API data must not remove these visual elements. The hero and overview share an account-scoped infinite query so counts and 2FA status use the same snapshot. Portfolio count badges explicitly describe owned NFTs; wallet counts, KYC and security indicators reflect actual state. Missing reviews or activity keep the styled sections visible with empty states, without sample people, wallet brands, verification levels or invented achievements.

## Validation

Go usecase tests cover reputation, cursor validation, contact validation and monetary validation. PostgreSQL handler integration covers known/empty stats, signature requirements, account isolation, hidden reviews and history retained after an NFT leaves. Frontend tests cover empty-but-visible reputation/history, paginated real activity, exact money formatting, multipart upload and profile save behavior. Local migrations use golang-migrate.

## Location, timezone and contact fields (2026-10-29)

- Country is a searchable list of ISO 3166-1 alpha-2 codes stored in the existing `profiles.country`; names come from `Intl.DisplayNames` in the UI language, Vietnam first. For Vietnam the city is one of the 34 provincial units in force since 1 July 2025 (`VN_PROVINCES`); other countries keep free text in `location`. A stored value outside the list stays as typed. Switching away from Vietnam clears a Vietnamese province.
- Timezone is a searchable list from `Intl.supportedValuesOf('timeZone')`, labelled "(UTC+07:00) Ho Chi Minh" and ordered by offset, with "use this browser's timezone". Legacy links some browsers report (`Asia/Saigon`) are mapped to current names; Go's tzdata accepts both.
- GitHub, X and Telegram are stored as bare usernames: a pasted profile URL or "@name" is reduced to the username on input. user-service validates them like the networks do (GitHub 1-39 with single inner hyphens, X 1-15, Telegram 5-32 starting with a letter) and answers one code per field (`FieldError`: INVALID_LOCATION, INVALID_CONTACT_EMAIL, INVALID_GITHUB, INVALID_TWITTER, INVALID_TELEGRAM, INVALID_PORTFOLIO_URL, INVALID_TIMEZONE, INVALID_COUNTRY), still an ErrValidation. Only changed fields are sent and checked, so an older stored value never blocks another save; old pasted URLs still render as links.
- The form checks before sending, shows each message under its field (aria-invalid/aria-describedby) and focuses the first wrong one; a server field code lands under the same field; other errors appear next to Save instead of the page top. The stray Telegram input above the general section moved to the social links group.
- The header gives each fact its own icon (role: briefcase, place: "Hà Nội, Việt Nam" with a pin, timezone: offset and local time with a clock) so the pin no longer reads as the role's icon when the row wraps; GitHub, X, Telegram and portfolio badges are links. The quick-edit modal uses the same country and city controls.
- Saving no longer remounts the profile: `MyProfileView` keyed `ProfileView` by `updated_at`, so every save, avatar upload or KYC submission reset the open tab to Overview and dropped the success toast. It is now keyed by account only; `ProfileView` takes fresh `profileData` in place (the saved result replaces the form while saving; otherwise unsaved edits are kept).

## Portfolio tabs and activity preview (2026-10-29)

- `GET /profiles/:username/portfolio` takes an optional `kind` (`nft_owned`, `asset_sold`, `asset_listed`; anything else is 400) and always returns `counts` for all three kinds, zeros included. Each portfolio tab pages its own kind on the server, so a tab never looks empty because the matching items sit past the first page of "all". The all-kinds query always runs and supplies the counts.
- The portfolio page shows four summary cards (NFTs, sold, listed, review average) that also switch the tab, NFT-style item cards with the image only when the URL is http(s) or same-origin (otherwise a deterministic gradient with the kind icon), a Snowtrace link only for a valid hash on Fuji or Avalanche, and per-tab empty states. Only the owner who can sell sees "List your first asset", which opens the upload screen.
- The overview's activity card shows the latest 4 entries; "View all activity" opens a dialog that holds the full list and the "load older" paging, so the overview no longer grows with history.
