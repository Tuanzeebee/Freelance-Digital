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
| D4–D6 | Phases 2–4 (public asset verify, ERC-721 AssetRegistry v3, x402) are added here when built. |

## Evidence

| Contract | Address | Snowtrace |
|---|---|---|
| AssetRegistry (v2) | `0x73a343aC31362fA33F752879f1DD7E69D795f8B5` | verified |
| ProvaEscrow | `0x25C8fB6001B3Df9e4eC3a2897632317b63cbed93` | verified |

Local stack on Fuji, 24/11/2026 (receipts checked, all `status=1`):

| What | Tx |
|---|---|
| `AssetRegistry.register` | `0xb769d548f3530dfb1b829373455dc14395c52666728922649a776acfc865ecda` |
| `ProvaEscrow.deposit` | `0x2b26a19d6a79845fa3bf7f266515438c86107ecbb451ba6d04d0a69c00c53654` |
| `ProvaEscrow.release` | `0xdc3ebfa3decabbbb16fb34c8ff6c1f26662b0f5e49ec4e64d6fa64c124b83518` |
| Anchor (from `0x53E4…E5B2` to itself, data = Merkle root) | `0x348a872ea0b28a09265b37f1a96172bd117d2205291b9e97c8b4500524811115` |

`/verify?order=d61668e7-…` on the local web: "verified, 3/3 events anchored". Staging evidence is added after the staging run.

`NEXT_PUBLIC_ANCHOR_ADDRESS` is a build-time web variable: set it to the anchor address on the staging build so the verify page checks the sender without the user typing it.

## Consequences

- Judges and users can check ownership and order history without trusting Prova.
- The anchor key needs a little Fuji AVAX on each environment; when it runs out, anchors stay `PENDING` and the proof page says so.
