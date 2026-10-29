# ADR-022: Wallet discovery and real profile identity

Date: 2026-10-25. Status: implemented.

## Findings

Wallet login previously relied exclusively on exact EIP-6963 connector IDs. The own-profile screen initialized a sample person and saved edits only into React state. Header/sidebar also had sample names, emails and initials. Consequently users could not identify the name stored in accounts and searchable by Chat.

## Changes

- Prefer EIP-6963 discovery for MetaMask/OKX/Core. Add separately targeted wagmi injected connectors using the provider's dedicated handle: OKX `window.okxwallet`, Core `window.avalanche`, MetaMask its identified provider. Never substitute a generic provider for OKX or Core. Uninstalled extensions remain installation links; request discovery and re-check on initialization/focus. No dependency added.
- Own profile loads GET /profiles/me using an account-scoped query. PATCH /profiles/me persists supported identity fields; existing backend transaction already synchronizes profiles to the accounts mirror used by /me and Chat. No new schema or backend identity endpoint is needed.
- After a successful save, update the current matching session only, the profile cache, public cards and Chat queries. Show server errors and preserve failed drafts. Avatar reads use the resolved /me URL, not the profile storage key.
- Header/sidebar use session identity; profile never defaults to a sample person. Show username explicitly and explain its existing one-rename rule. Search accepts @username and returns public usernames alongside display names so duplicate names are distinguishable.
- Hide sample reputation/security summaries, static activity timelines and fabricated portfolio projects. Profile wallet and skill panels show the real linked addresses/skills. Fields lacking a supported PATCH field are read-only; wallet addresses are never edited as ordinary profile text. The avatar generator is disabled rather than claiming a local edit is persisted. The standalone portfolio/wallet dashboards and KYC UI are separate existing surfaces, not completed by this change.

## Sources

- [Core extension detection](https://docs.core.app/docs/connect-your-dapp/core-extension/)
- [OKX extension detection](https://web3.okx.com/es-es/onchainos/dev-docs/wallet/dapp-connect/web-detect-okx-wallet)
- Installed @wagmi/core/src/connectors/injected.ts for the supported target-provider API.

## Validation

TypeScript and lint of changed frontend files pass. Targeted tests cover selected MetaMask/OKX/Core connectors, legacy discovery without provider collision, persisted profile edits, failed save drafts, Chat @username search and Dashboard regressions. Go notification-service suites pass including PostgreSQL Chat integration.

scripts/e2e_wallet_profile_chat.mjs passed against the local stack: two in-memory test wallets logged in via normal nonce/signature verification; profile names persisted and mirrored to /me; the other user was found by the new name; send/retry/history, RabbitMQ/WebSocket push and read receipt passed. This sends no blockchain transaction and never prints keys/tokens. Real installed browser extensions and browser-to-browser UI interaction remain unverified; browser Playwright packages are not installed.

## Pending wallet requests

AuthView uses a synchronous ref guard for repeated actions and a tab-scoped module guard for an in-flight wallet sign-in, including closing/reopening the modal. Both release in finally. Closing the modal cannot cancel an extension RPC. A wrapped provider error -32002 is translated into instructions to approve or reject the existing extension request; there is no automatic permission retry, timeout-based unlock or cross-tab coordination. Users must resolve a request already pending outside this page inside the wallet. Tests cover repeated clicks, modal remounts, lock release and wrapped provider errors.

## Profile wallet brand logos

Profile wallet logos reuse the existing MetaMask, OKX and Core assets. A dedicated connector is matched to a real linked address; the active connector takes precedence when an address exists in multiple wallet apps. A browser cache scoped by account and lowercase address retains only observed supported brands after successful SIWE/MFA or an authenticated linked connection. This is cosmetic metadata, never proof of wallet ownership, installation or authorization. Other accounts and unlinked addresses are filtered out; unknown brands keep a generic wallet icon.

The legacy backend `wallet_type` currently hardcodes MetaMask for external wallets, so the interface must not use it to infer a brand. No database change or invented backfill is needed for these presentation hints. A new browser learns a brand when the corresponding linked wallet connects or signs in. Storage failures never prevent authentication.
