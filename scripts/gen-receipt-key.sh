#!/usr/bin/env bash
# Generation receipt keys (ADR-060 §9.2). Writes GEN_RECEIPT_SIGNING_KEY (billing only) and
# GEN_RECEIPT_PUBLIC_KEYS (job/asset services) to the gitignored .env, or prints them with --print
# (for Vault / staging secrets). Never commit the private key.
set -euo pipefail
cd "$(dirname "$0")/.."
der=$(openssl genpkey -algorithm ed25519 -outform DER | base64 | tr -d '\n')
raw=$(echo "$der" | base64 -d | openssl pkey -inform DER -pubout -outform DER | tail -c 32 | base64 | tr -d '\n')
kid=$(echo "$raw" | base64 -d | sha256sum | cut -c1-16)
lines="GEN_RECEIPT_SIGNING_KEY=$der
GEN_RECEIPT_PUBLIC_KEYS={\"$kid\":\"$raw\"}"
if [ "${1:-}" = "--print" ]; then echo "$lines"; exit 0; fi
touch .env
if grep -q '^GEN_RECEIPT_SIGNING_KEY=' .env; then
  echo ".env already has GEN_RECEIPT_SIGNING_KEY; rotate by hand (ADR-060 §9.2)" >&2; exit 1
fi
printf '%s\n' "$lines" >> .env
echo "receipt key $kid written to .env"
