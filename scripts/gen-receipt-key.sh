#!/usr/bin/env bash
# Ed25519 receipt keys.
#   (default)   generation receipts (ADR-060 §9.2): GEN_RECEIPT_SIGNING_KEY (billing only) and
#               GEN_RECEIPT_PUBLIC_KEYS (job/asset services)
#   --evidence  PE-1 evidence receipts: EVIDENCE_SIGNING_KEY (asset-worker only) and
#               EVIDENCE_PUBLIC_KEYS (asset-service and asset-worker)
# Writes them to the gitignored .env, or prints them with --print (for Vault / staging secrets).
# Never commit the private key.
set -euo pipefail
cd "$(dirname "$0")/.."
prefix=GEN_RECEIPT
print=0
for a in "$@"; do
  case "$a" in
    --evidence) prefix=EVIDENCE ;;
    --print) print=1 ;;
    *) echo "usage: $0 [--evidence] [--print]" >&2; exit 2 ;;
  esac
done
der=$(openssl genpkey -algorithm ed25519 -outform DER | base64 | tr -d '\n')
raw=$(echo "$der" | base64 -d | openssl pkey -inform DER -pubout -outform DER | tail -c 32 | base64 | tr -d '\n')
kid=$(echo "$raw" | base64 -d | sha256sum | cut -c1-16)
lines="${prefix}_SIGNING_KEY=$der
${prefix}_PUBLIC_KEYS={\"$kid\":\"$raw\"}"
if [ "$print" = 1 ]; then echo "$lines"; exit 0; fi
touch .env
if grep -q "^${prefix}_SIGNING_KEY=" .env; then
  echo ".env already has ${prefix}_SIGNING_KEY; rotate by hand" >&2; exit 1
fi
printf '%s\n' "$lines" >> .env
echo "receipt key $kid written to .env"
