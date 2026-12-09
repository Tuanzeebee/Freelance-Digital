# Product facts (verified from the repo / chain, 24/11/2026)

| Fact | Source |
|---|---|
| AssetRegistry v3 ERC-721 "Prova Asset"/"PROVA" at 0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A, Fuji 43113, verified on Snowtrace | deploy + `name()`/`symbol()` eth_call, Routescan getsourcecode |
| AssetRegistry v2 0x73a343aC31362fA33F752879f1DD7E69D795f8B5, ProvaEscrow 0x25C8fB6001B3Df9e4eC3a2897632317b63cbed93, both verified | Routescan |
| Register + mint tx 0x873e568e…7f62, gasUsed 182 541 | Fuji receipt |
| Anchor tx 0x348a872e…1115 from anchor key 0x53E4…E5B2 | Fuji tx |
| Real money: VietQR in VND only (ADR-011); Decree 52/2024 needs a payment-intermediary licence | CLAUDE.md, memory escrow-legal-redesign |
| Load test: k6 100/250/500 VU, 0 errors (ADR-057) | memory capacity-plan-status |
| Android app: Google Play closed testing (1.0.0) | memory play-closed-test-status |
| MCP server for Claude + ChatGPT (ADR-060) | memory, services/mcp-server |
| Backend services: api-gateway, user, asset, blockchain, escrow, dispute, job, notification, billing, mcp-server (Go) + ai-service (Python) = 11 | CLAUDE.md monorepo |
| Web tests 2,150 passing; AssetRegistry tests 29, coverage 100% | vitest / hardhat coverage run 24/11 |
| AI: matching SBERT multilingual (VI), similarity tree-sitter + winnowing | CLAUDE.md |

| x402 paid similarity check on staging: settle tx 0x9dbed42010970d6254c0b7014eb1cdc9c644ef1b5d28fbe390b6e7efe89c5ab3, Fuji block 61604989, success, 0.01 USDC; replay → 402 nonce_used (25/11) | Fuji receipt, ADR-063 §x402 |

Not claimed (no data): user counts, revenue, partners.
