# ADR-063: Avalanche showcase for UNIHACK 2026

- **Status:** Proposed (24/11/2026, branch `feature/unihack-avalanche`)
- **Context:** plan `docs/superpowers/plans/2026-11-24-unihack-avalanche-showcase.md`. Related: ADR-002 (AssetRegistry v2), ADR-004 (escrow anchor), ADR-011 (VietQR real money, crypto demo), ADR-054 (wallet sandbox).

## Context

Prova is in the UNIHACK top 10 (Avalanche hackathon, Final Demo Day 30/11/2026). Avalanche Integration is 25 of 100 points, and the rules ask to "put one real part of it on Avalanche". Before this ADR the chain parts existed but were hard to see: the crypto rail was off by default, the contracts were not verified on Snowtrace, and the README did not mention Avalanche.

## Decision

| # | Decision |
|---|---|
| D1 | Avalanche is the trust layer, not the money layer. Real money stays VietQR only (ADR-011). Every chain feature here runs on Fuji 43113, has no exchange rate and is labelled testnet. |
| D2 | Both Fuji contracts are verified on Snowtrace through Routescan's etherscan-compatible API (`contracts/hardhat.config.cjs`, no real API key needed). |
| D3 | Staging runs the registrar, the evidence anchor and the wallet sandbox on Fuji. The wallet rail is still visible only to `SANDBOX` accounts (ADR-054), so ordinary users keep seeing VietQR only. Each flag goes to staging only after the same flow passed on the local stack. |
| D4 | Public asset verify: `/verify?asset=<uuid>`, signed in or not. The browser reads `AssetRegistry.verifyOwnership()` through a plain viem client (no WagmiProvider on public routes, ADR-056); when chain and platform record differ, the page says the chain is right. Asset pages link to it. |
| D5 | `AssetRegistry` v3 is itself an ERC-721 ("Prova Asset", "PROVA"), `tokenId = uint256(assetId)`. `register` mints with `_mint` (no receiver callback). Standard ERC-721 transfers replace `transfer(bytes32,address)`; `_update` keeps `Asset.owner` in sync, emits `AssetTransferred`, and refuses unless the asset is ACTIVE. `tokenURI` is empty for now. v3 is a new address; each Asset keeps the contract it was registered on (attestation JSON), so v2 Assets stay verifiable. Gas: register ~183–195k (v2 ~147k), deploy ~2.34M. |
| D6 | x402 v2 paywall on the similarity check, Fuji testnet USDC only. Values in §x402. Prova runs its own facilitator inside blockchain-service (the public x402.org facilitator does not support Fuji); the gateway does verify → serve → settle and settles only after the upstream returns 2xx. |

## Evidence

| Contract | Address | Snowtrace |
|---|---|---|
| AssetRegistry v3 (ERC-721) | `0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A` | verified |
| AssetRegistry v2 (earlier Assets) | `0x73a343aC31362fA33F752879f1DD7E69D795f8B5` | verified |
| ProvaEscrow | `0x25C8fB6001B3Df9e4eC3a2897632317b63cbed93` | verified |

Local stack on Fuji, 24/11/2026 (receipts checked, all `status=1`):

| What | Tx |
|---|---|
| `AssetRegistry.register` | `0xb769d548f3530dfb1b829373455dc14395c52666728922649a776acfc865ecda` |
| `ProvaEscrow.deposit` | `0x2b26a19d6a79845fa3bf7f266515438c86107ecbb451ba6d04d0a69c00c53654` |
| `ProvaEscrow.release` | `0xdc3ebfa3decabbbb16fb34c8ff6c1f26662b0f5e49ec4e64d6fa64c124b83518` |
| Anchor (from `0x53E4…E5B2` to itself, data = Merkle root) | `0x348a872ea0b28a09265b37f1a96172bd117d2205291b9e97c8b4500524811115` |

`/verify?order=d61668e7-…` on the local web: "verified, 3/3 events anchored".

v3 on the local stack (owner registered asset `56c39d16-…` through the web UI with a Privy wallet): tx `0x873e568e9f79e768ed8ed25406bb83dfb8a2dcfa812d29a119e47a354f4b7f62`, status 1, gas 182 541, logs `AssetRegistered` + ERC-721 `Transfer(0x0 → 0x9d33…79f3, tokenId)`; `ownerOf` = seller, `balanceOf` = 1; `/verify?asset=56c39d16-…` "ownership confirmed". The v2 Asset `2930e79a-…` still verifies against v2. Staging evidence is added after the staging run.

Staging `provaspace.app` at `f8a183ca` (25/11): registrar signs for v3, anchorer `0x53E4…E5B2` enabled; 19 pending batches (escrow 6, job 13) anchored; `/verify?order=a9a4b364-…` "verified, 2/2 events anchored" (tx `0xe4eafda381db3063b96bba684681ccaf27b3acd90c804dba6d5414fbdeb0a38e`); `/verify?asset=8f42de15-…` (v2 asset) "ownership confirmed" signed out. Owner then registered asset `dd0f580a-…` on staging through the UI: tx `0xdfe57aad6794f88994cffd756b4db3d9057af61cd424316390af9c2f1791271f`, status 1, gas 165 441, `AssetRegistered` + ERC-721 `Transfer` to `0x9d33…79f3`, `ownerOf` = seller, attestation contract = v3; `/verify?asset=dd0f580a-…` "ownership confirmed". Staging and local share the anchor key, so local anchoring is switched off (`ANCHOR_PRIVATE_KEY=` in the worktree `.env`).

`NEXT_PUBLIC_ANCHOR_ADDRESS` is a build-time web variable: set it to the anchor address on the staging build so the verify page checks the sender without the user typing it.

## x402

Checked 25/11/2026 against `coinbase/x402` `specs/x402-specification-v2.md`, `specs/transports-v2/http.md`, `specs/schemes/exact/scheme_exact_evm.md` and on-chain reads of the token. The spec moved to v2 since the plan was written; the design did not change, only names:

| Item | Plan (v1 guess) | Chosen (v2) |
|---|---|---|
| Version | `x402Version: 1` | `2` |
| Network | `avalanche-fuji` | `eip155:43113` (CAIP-2) |
| Price field | `maxAmountRequired` | `amount` (atomic string) |
| 402 requirements | JSON body | header `PAYMENT-REQUIRED` = base64 JSON `PaymentRequired`; the body carries the same object next to our envelope |
| Client payment header | `X-PAYMENT` | `PAYMENT-SIGNATURE` = base64 JSON `PaymentPayload` (v1 `X-PAYMENT` not accepted) |
| Settle header | `X-PAYMENT-RESPONSE` | `PAYMENT-RESPONSE` = base64 JSON `{success, errorReason?, payer, transaction, network}` |

- `PaymentRequired`: `{x402Version:2, error?, resource:{url, description, mimeType}, accepts:[PaymentRequirements]}`.
- `PaymentRequirements`: `{scheme:"exact", network:"eip155:43113", amount:"10000", asset:<USDC>, payTo, maxTimeoutSeconds:60, extra:{name:"USD Coin", version:"2"}}`. 10000 atomic = 0.01 testnet USDC.
- `PaymentPayload`: `{x402Version:2, resource?, accepted:PaymentRequirements, payload:{signature, authorization:{from,to,value,validAfter,validBefore,nonce}}}`; numbers as decimal strings, `nonce` 32-byte hex.
- Token: USDC Fuji `0x5425890298aed601595a70AB815c96711a31Bc65`, `name()` "USD Coin", `version()` "2", 6 decimals, EIP-3009. `DOMAIN_SEPARATOR` = `0xfe9fa105a0e9629446730e544caa6b8d05d8d4fc93451750dc50e2ddd6d374b3` (chainId 43113, verifyingContract = token), `TRANSFER_WITH_AUTHORIZATION_TYPEHASH` = `0xd099cc98ef71107a616c4f0f941f04c322d8e254fe26b3c6668db87aae413de8`.
- Verify checks: version 2, scheme, network, asset, `to == payTo`, `value == amount`, `validAfter <= now < validBefore`, EIP-712 signer == `from`, `balanceOf(from) >= value`, `authorizationState(from, nonce) == false`. Reason codes: `invalid_x402_version`, `invalid_scheme`, `invalid_network`, `invalid_exact_evm_payload_signature`, `invalid_exact_evm_payload_recipient_mismatch`, `invalid_exact_evm_payload_authorization_value`, `invalid_exact_evm_payload_authorization_valid_after`, `invalid_exact_evm_payload_authorization_valid_before`, `insufficient_funds`, `nonce_used`.
- Settle: the relayer key in blockchain-service sends `transferWithAuthorization(from,to,value,validAfter,validBefore,nonce,v,r,s)` and pays the AVAX gas; success only on receipt status 1. A replayed payload fails with `nonce_used`.
- Wiring: gateway `POST /api/v1/x402/similarity/check` (only when `X402_ENABLED=true`, 30/min per IP) → blockchain-service `POST /x402/verify|settle` with body `{"payment": "<base64>"}`. blockchain-service keeps payTo/asset/price in its own config and compares them with `accepted`, so it never trusts requirements sent by the caller. x402 reuses the wallet-sandbox relayer `txsend.Sender` (one nonce sequence), so `X402_ENABLED` needs `CRYPTO_SANDBOX_ENABLED=true`. Settle gas cap 300k.
- Demo agent: `scripts/x402-agent/agent.mjs` (viem `signTypedData`); the MCP page `?v=mcp` shows the curl and agent command.
- Local check 25/11 (agent with an empty throwaway wallet): 402 offer as above; the viem signature passed the Go EIP-712 check against the real Fuji USDC domain; the Fuji read answered `insufficient_funds`. Funded local run 25/11: 402 → paid → 200 with the similarity result; settle tx [0x00d6af5e…](https://testnet.snowtrace.io/tx/0x00d6af5e3111e8f65f2a1f077e19ecfdb0b38f52bd8a7acb824be247cc1d8042) (Fuji block 61603906, success, relayer paid gas, agent 20 → 19.99 USDC); the same payment sent again → 402 `nonce_used`. Staging run 25/11 (provaspace.app, release a1e9f386): settle tx [0x9dbed420…](https://testnet.snowtrace.io/tx/0x9dbed42010970d6254c0b7014eb1cdc9c644ef1b5d28fbe390b6e7efe89c5ab3) (Fuji block 61604989, success), replay → 402 `nonce_used`.
- Envelope exception: the 402 response is our envelope (`success:false`, `error.code = "payment_required"` or the reason code) plus the `PaymentRequired` fields at top level.

## Consequences

- Judges and users can check ownership and order history without trusting Prova.
- The anchor key needs a little Fuji AVAX on each environment; when it runs out, anchors stay `PENDING` and the proof page says so.
