# Freelance Digital

Production-grade monorepo for the Freelance Digital platform — a decentralized
freelance marketplace backed by smart contracts, microservices, and ML.

## Built on Avalanche

Avalanche is Prova's **trust layer**: anyone can read which wallet an Asset is registered to,
since when, and what happened to an order, straight from the chain. A record is not proof of
authorship, originality or safety.
Real money (VND) moves only through VietQR, as Vietnamese law requires (ADR-011).
Everything on-chain runs on **Fuji testnet (chain 43113)**, has no exchange rate and
cannot be cashed out.

| On-chain part | What it proves | Fuji address |
|---|---|---|
| `AssetRegistry` v3 (ERC-721 "Prova Asset / PROVA") | Which wallet registered a bundle hash and when, with an EIP-712 attestation that the bundle went through Prova's upload process (hash, ClamAV, duplicate-bundle check; code comparison covers supported languages only and uses a reference corpus, not Prova's catalogue). The contract's commit-reveal, `fingerprintRoot` and `cid` fields are not used yet (empty). Registering mints the Asset as an NFT to the seller's own wallet (`tokenId = assetId`); the contract can lock the NFT while an Asset is flagged as disputed, but Prova does not send that flag yet. | [`0x0Cf7…E75A`](https://testnet.snowtrace.io/address/0x0Cf77B6B4F50a71F2b916A92728a0Ac209B1E75A#code) (v2 [`0x73a3…f8B5`](https://testnet.snowtrace.io/address/0x73a343aC31362fA33F752879f1DD7E69D795f8B5#code): earlier Assets, still verifiable) |
| `ProvaEscrow` | Testnet escrow for SANDBOX accounts (ADR-054): signed quote, deposit, release/refund by the arbiter, buyer reclaim after 30 days. | [`0x25C8…ed93`](https://testnet.snowtrace.io/address/0x25C8fB6001B3Df9e4eC3a2897632317b63cbed93#code) |
| Evidence anchor | Merkle root of every order/case history, sent as a 0-value transaction. Altering one past event breaks the proof. | [`0x53E4…E5B2`](https://testnet.snowtrace.io/address/0x53E42903e86acE6D6598DC6C3995D6DED1CaE5B2) (no contract) |

Sample transactions: [register an Asset + mint its NFT](https://testnet.snowtrace.io/tx/0x873e568e9f79e768ed8ed25406bb83dfb8a2dcfa812d29a119e47a354f4b7f62) ·
[escrow deposit](https://testnet.snowtrace.io/tx/0x2b26a19d6a79845fa3bf7f266515438c86107ecbb451ba6d04d0a69c00c53654) ·
[escrow release](https://testnet.snowtrace.io/tx/0xdc3ebfa3decabbbb16fb34c8ff6c1f26662b0f5e49ec4e64d6fa64c124b83518) ·
[anchor of an order history](https://testnet.snowtrace.io/tx/0x348a872ea0b28a09265b37f1a96172bd117d2205291b9e97c8b4500524811115).

**Check it yourself:** `/verify?asset=<id>` compares Prova's record with
`AssetRegistry` in your browser and, once the asset has signed evidence receipts, checks them and a bundle you downloaded
(`node scripts/verify_asset.mjs <id> --file bundle.zip` does the same outside the browser); `/verify?order=<id>` or `/verify?case=<id>`
re-hashes the history and reads the anchor tx from Fuji; `/verify?code=PRV-…`
checks a license. All contracts are verified on Snowtrace. Design:
[ADR-063](docs/decisions/063-unihack-avalanche-showcase.md).

## Layout

```
Freelance-Digital/
├── apps/
│   ├── web/                  Next.js 14 (App Router + wagmi)
│   └── mobile/               Flutter
├── services/
│   ├── api-gateway/          Go + Fiber  (JWT, rate limit, CORS, reverse proxy)
│   ├── user-service/         Go + Fiber + PostgreSQL
│   ├── asset-service/        Go + Fiber + MinIO + RabbitMQ publisher
│   ├── blockchain-service/   Go + Fiber (contract bindings, wallet, listener)
│   ├── ai-service/           Python + FastAPI (matching / similarity / pricing)
│   └── notification-service/ Go + Fiber (email, websocket, MQ consumer)
├── contracts/                Solidity + Hardhat (AssetRegistry, ProvaEscrow)
├── infrastructure/
│   ├── k8s/                  Manifests (namespaces, deployments, services, ingress, configmaps, secrets)
│   ├── helm/                 Helm chart `freelance-platform`
│   ├── docker/               Local backing infra docker-compose
│   └── terraform/            IaC for VPS provisioning
├── monitoring/
│   ├── prometheus/
│   ├── grafana/
│   └── loki/
├── .github/workflows/        ci.yml, cd-staging.yml, cd-production.yml
├── turbo.json                Turborepo pipeline
├── docker-compose.yml        Local all-in-one
└── Makefile                  Shortcuts
```

## Quick start

```bash
# Start the whole stack locally
make up

# Or run individual pieces
make web         # Next.js dev server on :3000
make gateway     # api-gateway on :8080
make ai          # ai-service on :8084
make contracts   # compile + test smart contracts
```

For the full clone → pull → daily-dev workflow (including what to run after
`git pull`, dependency changes, schema migrations, and pre-push checks), see
[`docs/onboarding.md`](./docs/onboarding.md).

## Ports

| Service              | Port  |
| -------------------- | ----- |
| web                  | 3000  |
| api-gateway          | 8080  |
| user-service         | 8081  |
| asset-service        | 8082  |
| blockchain-service   | 8083  |
| ai-service           | 8084  |
| notification-service | 8085  |
| postgres             | 5432  |
| rabbitmq             | 5672 / 15672 |
| redis                | 6379  |
| prometheus           | 9090  |
| grafana              | 3001  |
| loki                 | 3100  |

## CI / CD

### GitHub Actions (primary)
- `.github/workflows/ci.yml` — lint, typecheck, build for every service on PRs
- `.github/workflows/cd-staging.yml` — auto-deploy `main` to staging
- `.github/workflows/cd-production.yml` — manual-approval deploy on release

### Jenkins (self-hosted, optional)
- `Jenkinsfile` — declarative pipeline mirroring the workflows above, with
  build/test/deploy stages that run every toolchain inside ephemeral Docker
  containers (no language SDKs required on the agent).
- `infrastructure/jenkins/` — controller + agent compose stack.
- See [`docs/jenkins-setup.md`](./docs/jenkins-setup.md) for setup,
  plugins, and credentials.

```bash
make jenkins-up    # Start Jenkins controller + agent on :8080
make health        # Health-check every service via /health
```

## License

MIT. See [LICENSE](./LICENSE).
