# ADR-024: Account links, live wallet discovery and usable Chat search

Date: 2026-10-25. Status: implemented.

## Account navigation

ClientLayout mounted DashboardHeader without setActiveSidebar. Menu buttons therefore closed without navigating. Account entries now have real dashboard query-string URLs and use the existing requestOpen event on ordinary clicks. Modified clicks retain native link behavior. KYC appears only when the own profile reports approved; the fictitious 2.500 USDC balance is removed. Direct login/register query URLs are recognized by ClientLayout, including a wallet-install continuation in a fresh tab.

## Wallet installation

Keep EIP-6963 listeners active before requesting providers. While the login screen is mounted, re-request discovery/probe dedicated legacy globals once per second and on focus, visibility, pageshow and initialized events. Only changed provider references rerender the UI. Cache actual late announcements so the brand-specific wagmi fallback can use a provider even before wagmi adds its discovered connector. Listeners/timers are cleaned up on unmount; no installation flag is stored in localStorage and no cache clearing is used.

OKX/Core install links go directly to the official browser extension listings, rather than wallet websites that can show an unrelated web-wallet login. An installation card enters a waiting flow; repeated ordinary clicks do not reopen the store. Actual provider discovery replaces it with the installed/connect button immediately. Installation/unlock is distinct from signing into Prova; SIWE signature verification still authorizes the application session.

Browser installation does not guarantee injection into documents that were already open. A website cannot force that browser behavior or infer successful installation from visiting a store. In that case the waiting flow offers a fresh Prova login tab, preserving a simple continuation without asking the user to reload or clear cache. Detection is never falsely marked successful merely because the store was opened.

Sources: [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963), [Core detection](https://docs.core.app/docs/connect-your-dapp/detect-core/), [OKX extension installation](https://web3.okx.com/es-es/onchainos/dev-docs/wallet/dapp-connect/web-detect-okx-wallet).

## Chat search

Prefix-only full-name matching missed middle/last names. Migration notification 0004 adds accent-normalized, indexed full-text word/prefix search and an indexed wallet-address prefix lookup; no Postgres extension/dependency is required. @username is normalized at both API/client boundaries. Results expose only public name, username and account ID, never email. Deleted, banned and the caller's own account remain excluded. UI explains supported search inputs and self exclusion.

Tests cover real PostgreSQL name words/Vietnamese accents/wallets/self and banned exclusions; menu URLs and event navigation; late provider injection without events; EIP-6963 announcements without a wagmi-discovered connector; and install-to-detected-to-SIWE transition without page reload.

## Homepage Get started

The hero CTA checks getSession(), awaiting restoreSession() if needed. An unauthenticated visitor gets the existing login popup. A real signed-in session opens the dashboard directly with the account role and default tab (client: post-job; freelancer: job-recommendations; admin: verify), including fresh accounts. Cached display-profile/onboarding flags do not decide authentication. Six component tests cover anonymous/stale display data, the three roles, and an in-flight session restore.

Landing header navigation omits the Dashboard menu link and separate dashboard buttons (desktop/mobile). The Get started CTA remains the session-aware entry point. Workspace header omits the standalone Home button; logo/account-menu navigation remains available.
