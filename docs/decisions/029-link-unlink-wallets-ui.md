# ADR-029: Link and unlink wallets from the profile

Date: 2026-10-28. Status: implemented for local validation (plan phases 1 and 2; changing the primary wallet is deferred).

## Problem

The profile "Manage Wallets" tab only listed linked addresses. The backend already had SIWE linking (`POST /auth/wallets/nonce` + `POST /auth/wallets`, message bound to the account) and `DELETE /auth/wallets/:id`, but nothing in the UI called them; the only caller linked the first wallet implicitly at marketplace checkout. `MultiWalletView` "connect wallet" is a mock with random addresses and is not mounted. Unlinking published no event, an embedded Privy wallet could be unlinked although the next Privy login re-attaches it, and the wallet routes had no route rate limit.

## Decision

Frontend: `LinkedWalletsPanel` replaces the read-only list in the profile wallet tab (also used by the edit modal).

- Rows: brand icon (ADR-028), name, address, "Primary" badge, link date; primary first, then by link date.
- "Link a new wallet": MetaMask / OKX / Core only (ADR-005); not installed → install link. Connects the dedicated connector (or switches to it when already connected), switches to Fuji, signs the account-bound SIWE message, posts it with `wallet_type`, reloads `/me`, refreshes the overview count. The address selected in the extension is the one linked; an address already on this account is refused before any signature.
- "Unlink" needs an in-page confirmation (no `confirm()` in the viewer); the primary wallet warns that the oldest remaining wallet becomes primary. The embedded wallet has no unlink action. When the unlinked wallet is the access token's `wallet` claim, the token is re-issued so the claim follows the promoted primary.
- Bilingual messages for WALLET_ALREADY_LINKED (another account), WALLET_LAST_CREDENTIAL, WALLET_EMBEDDED_LOCKED, SIWE_EXPIRED / SIWE_NONCE_INVALID and RATE_LIMITED; wallet rejection and pending requests reuse `errorMessage`.

Backend (user-service):

- `UnlinkWallet` refuses an embedded wallet: 409 `WALLET_EMBEDDED_LOCKED`.
- Unlinking inserts `auth.wallet.unlinked {account_id, address, was_primary, new_primary, at}` in the outbox inside the same transaction as the delete and primary promotion, mirroring `auth.wallet.linked`.
- Per-IP route limits: link nonce 30/15 min, link 20/15 min, unlink 20/15 min (on top of the per-address nonce limit).
- OpenAPI now states the actual 400 for WALLET_LAST_CREDENTIAL.

No limit on wallets per account was added (not decided).

### Wallet installed while the page is open

Browsers inject a newly installed extension only into pages loaded after the install, so a tab open before it never sees the wallet; no discovery can avoid one reload (wallet kits show the same "refresh" step). Clicking "Install" opens the store in a new tab and turns that row into "Waiting for wallet" while EIP-6963 discovery keeps polling; clicking it again links at once if the wallet appeared. A numbered three-step guide ends in a single same-tab "Reload to detect the wallet" link to this URL plus `?linkWallet=<id>`. After the reload the dashboard restores the profile tab, `MyProfileView` opens the wallet tab and the panel opens the chooser in its waiting state, then drops the parameter from the URL. Mobile deep links into wallet in-app browsers and WalletConnect are not done yet.

Sign-in uses the same `WalletInstallGuide` (shared component). It replaces the former "continue in a new Prova tab" link to `/?v=login&wallet=<id>`, which left two Prova tabs, always landed on the login screen and never cleared `wallet` from the URL. The reload now targets the page the user is on plus `?wallet=<id>`; `ClientLayout` reopens the sign-in modal over it when signed out (already signed in: the parameter is only dropped), `AuthView` starts waiting for that wallet and drops the parameter. Old `/?v=login&wallet=<id>` links still work. The guide only appears on the wallet picker, never during the TOTP step. URL helpers live in `lib/wallets.ts` (`walletFromUrl`, `urlWithWallet`, `dropWalletParam`).

## Deferred: changing the primary wallet

asset-service and checkout rely on the primary wallet carried in the access token; Assets, NFTs and Stake registered from the old primary would no longer match. It needs its own impact review before an endpoint is added.

## Validation

Go: unlink publishes the event with/without promotion, embedded refusal publishes nothing; existing unlink tests still pass; OpenAPI contract test passes. Web: panel tests (ordering, embedded without unlink, link with brand, own-address refusal, another-account error, confirmation, primary warning, last-credential refusal); `unlinkWallet` tests (no re-issue for another wallet, re-issue for the token's wallet, refusal keeps the session). Real browser extensions were not exercised.
