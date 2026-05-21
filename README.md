# Freelance Digital

Production-grade monorepo for the Freelance Digital platform — a decentralized
freelance marketplace backed by smart contracts, microservices, and ML.

## Layout

```
Freelance-Digital/
├── apps/
│   ├── web/                  Next.js 14 (App Router + wagmi)
│   └── mobile/               Flutter
├── services/
│   ├── api-gateway/          Go + Fiber  (JWT, rate limit, CORS, reverse proxy)
│   ├── user-service/         Go + Fiber + PostgreSQL
│   ├── asset-service/        Go + Fiber + IPFS + RabbitMQ publisher
│   ├── blockchain-service/   Go + Fiber (contract bindings, wallet, listener)
│   ├── ai-service/           Python + FastAPI (matching / similarity / pricing)
│   └── notification-service/ Go + Fiber (email, websocket, MQ consumer)
├── contracts/                Solidity + Hardhat (AssetRegistry)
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
