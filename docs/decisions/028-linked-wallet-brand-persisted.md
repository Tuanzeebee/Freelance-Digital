# ADR-028: Linked wallet software stored on the account

Date: 2026-10-27. Status: implemented for local validation.

## Problem

The profile overview "Web3 Wallets" card and the wallet tab show a MetaMask/OKX/Core icon per linked wallet. The brand was only remembered in this browser's localStorage, so another device, another browser or cleared site data showed a generic icon. `account_wallets.wallet_type` existed, but SIWE login and linking always wrote `'metamask'` (also the column default), so it carried no information.

## Decision

- `wallet_type` is the wallet software the client connected through: `metamask | okx | core`, or `embedded` (set only by the Privy exchange). It is display metadata, not proof: neither SIWE nor the server can verify which extension signed.
- Migration 0012 drops the default, clears every non-embedded value (all were the hard-coded default) and adds a CHECK. NULL means not observed yet. Down restores the old default.
- `POST /auth/wallet/verify` and `POST /auth/wallets` accept an optional `wallet_type`. A new wallet stores it. A login with a different reported type updates the existing external wallet (the same key can be opened in another wallet app); an omitted type keeps the stored one. A failed metadata write is logged and never blocks the login. Invalid values are rejected (400 `WALLET_TYPE_INVALID`) before the nonce is consumed.
- `PATCH /auth/wallets/:id {wallet_type}` (access token, 30/15 min) records the type of the caller's own external wallet. Another account's wallet is 404; an embedded wallet keeps its type. No signature: it only changes the caller's own display metadata.
- `/me` already returns `wallets[].id` and `wallet_type`; the session keeps them as `walletInfo`.

## Client resolution (useLinkedWalletBrands)

Per linked address: server `embedded` → live wagmi connection with a dedicated connector → stored server type → this browser's memory. A live connection that differs from the server, or browser memory where the server has no type, is sent with PATCH once per page load, then the session reloads. Browser memory never overrides a type another device stored. This backfills wallets linked before this change without asking the user to re-link.

The overview card shows one icon per distinct software, plus a generic icon while some linked wallet's software is still unknown. Embedded wallets show "Privy Embedded".

## Validation

Go usecase tests cover storing/updating/keeping the type on login, link, invalid values without consuming the nonce, owner-only PATCH and immutable embedded wallets; the OpenAPI contract test covers the new route. Frontend tests cover `/me` parsing, request bodies, server-first resolution, backfill, single send, failure fallback, the generic/embedded icons, AuthView and the marketplace wallet gate passing the brand.
