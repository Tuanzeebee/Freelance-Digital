# blockchain-service

Non-custodial registrar for `AssetRegistry.sol` (Module 03 spec v2 §4–§6). It **never sends transactions**: the registrar key only signs EIP-712 `RegisterAttestation`s, and the seller submits `register()` from their own wallet.

| Consumes (`asset.events`) | Does | Publishes |
|---|---|---|
| `registry.attestation_requested` | signs an attestation binding `owner = seller_wallet`, random 256-bit nonce, deadline +30 min | `registry.attestation_issued` |
| `registry.tx_submitted` | polls the receipt (≤30 min) and checks status, `tx.to == registry`, `AssetRegistered(assetId, seller, contentHash)` | `registry.confirmed` (with `error` on any mismatch) |

The consumer survives broker restarts: `ConsumeForever` redials and rebinds with capped backoff (1s → 30s); in-flight verifications don't block the reconnect (unacked messages are redelivered and handled idempotently downstream).

Env: `RPC_URL`, `ASSET_REGISTRY_ADDRESS`, `REGISTRAR_PRIVATE_KEY` (must hold `REGISTRAR_ROLE`; Vault in production, never committed), `RABBITMQ_URL`. Without address/key the pipeline is disabled and only `/health` runs.

Tests deploy the real hardhat artifact (`internal/contract/testdata/AssetRegistry.bin` — re-copy from `contracts/artifacts` after contract changes, together with `AssetRegistry.abi.json`) on go-ethereum's simulated chain, so the EIP-712 digest is checked against what the contract actually recovers:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod   -w /src/services/blockchain-service -e GOTOOLCHAIN=local golang:1.22-alpine go test ./...
```
