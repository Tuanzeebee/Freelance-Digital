# x402 demo agent

An AI agent with no Prova account buys one similarity check for **0.01 testnet USDC on Avalanche Fuji**, using x402 v2 (ADR-063 §x402). Fuji only: no exchange rate, no real money (ADR-011).

```
agent ──POST /api/v1/x402/similarity/check──▶ gateway ──▶ 402 + PAYMENT-REQUIRED
agent signs EIP-3009 TransferWithAuthorization (viem)
agent ──same POST + PAYMENT-SIGNATURE──▶ gateway ──verify──▶ blockchain-service
                                         gateway ──serve───▶ ai-service /similarity/check
                                         gateway ──settle──▶ blockchain-service ──transferWithAuthorization──▶ USDC (Fuji)
agent ◀── 200 + result + PAYMENT-RESPONSE (tx hash)
```

Prova settles only after ai-service answered 2xx; an ai error is returned and nothing is charged. A replayed payment gets `402 nonce_used`.

Local run 25/11: settle tx [`0x00d6af5e…`](https://testnet.snowtrace.io/tx/0x00d6af5e3111e8f65f2a1f077e19ecfdb0b38f52bd8a7acb824be247cc1d8042) on Fuji, replay → `402 nonce_used`. Staging run 25/11 against `https://provaspace.app`: settle tx [`0x9dbed420…`](https://testnet.snowtrace.io/tx/0x9dbed42010970d6254c0b7014eb1cdc9c644ef1b5d28fbe390b6e7efe89c5ab3), replay → `402 nonce_used`.

## Run

Node 20+, from the repo root (viem resolves from the root `node_modules`):

```bash
AGENT_PRIVATE_KEY=0x… node scripts/x402-agent/agent.mjs path/to/main.py python
AGENT_PRIVATE_KEY=0x… node scripts/x402-agent/agent.mjs main.py python https://provaspace.app/api/v1/x402/similarity/check --replay
```

The script never prints the key or the signature. It refuses to pay anything other than an `exact` offer on `eip155:43113`.

## Setup (once)

1. **Agent wallet:** a fresh testnet-only key. Get Fuji USDC from https://faucet.circle.com (network Avalanche Fuji). One check costs 0.01 USDC. The agent needs no AVAX: Prova's relayer pays the settle gas.
2. **Relayer:** the wallet-sandbox relayer (`RELAYER_PRIVATE_KEY`, ADR-054) needs a little Fuji AVAX.
3. **`.env`** (both gateway and blockchain-service read these):
   ```
   CRYPTO_SANDBOX_ENABLED=true        # x402 reuses the sandbox relayer
   X402_ENABLED=true
   X402_PAY_TO=0x…                    # Prova address that receives testnet USDC
   # optional: X402_USDC (default Fuji USDC 0x5425…Bc65), X402_PRICE_ATOMIC (default 10000 = 0.01)
   ```
4. Restart `api-gateway` and `blockchain-service`; `GET :8083/health` shows `"x402":"enabled"`. ai-service must be up with its index loaded (`GET /api/v1/similarity/status`), otherwise the check returns 503 and nothing is charged.
