#!/usr/bin/env bash
# Reset the isolated E2E stack (compose project p3e2e) between E2E runs:
# Optional since P4b: the scripts tolerate each other's data and run in any order. Use it to
# shrink a long-lived stack or to recreate an anvil made the old way (--network p3e2e_default).
#   1. TRUNCATE assets CASCADE
#   2. Redis FLUSHALL            (stale counters of deleted assets break the analytics rollup)
#   3. Meilisearch reindex       (drops documents of the truncated assets)
#   4. purge RabbitMQ queues e2e.*  (test-declared queues keep messages from older runs)
#   5. recreate anvil + redeploy AssetRegistry + restart blockchain-service
#      (an anvil container restarted with `docker start` answers empty replies on host port 8545)
#
# Only ever touches p3e2e-* containers and the `anvil` container. Never the dev stack.
# See services/asset-service/test/e2e/README.md.
set -euo pipefail
cd "$(dirname "$0")/.."

need() { docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null | grep -q true || { echo "e2e-reset: $1 is not running (start the p3e2e stack first)"; exit 1; }; }
for c in p3e2e-postgres-1 p3e2e-redis-1 p3e2e-rabbitmq-1 p3e2e-asset-worker-1; do need "$c"; done

echo "1/5 assets"
docker exec p3e2e-postgres-1 psql -U freelance -d freelance -q -c "TRUNCATE assets CASCADE"
echo "2/5 redis"
docker exec p3e2e-redis-1 redis-cli FLUSHALL >/dev/null
echo "3/5 search"
MSYS_NO_PATHCONV=1 docker exec p3e2e-asset-worker-1 /asset-worker reindex
echo "4/5 queues"
for q in $(docker exec p3e2e-rabbitmq-1 rabbitmqctl list_queues -q name | tr -d '\r' | grep '^e2e\.' || true); do
  docker exec p3e2e-rabbitmq-1 rabbitmqctl purge_queue -q "$q"
  echo "  purged $q"
done
echo "5/5 anvil"
docker rm -f anvil >/dev/null 2>&1 || true
# The host port lives on the default bridge network; p3e2e_default is a second network, so
# e2e_escrow.py can disconnect anvil from the stack ("RPC down") without losing port 8545.
docker run -d --name anvil -p 8545:8545 --entrypoint anvil \
  ghcr.io/foundry-rs/foundry:latest --host 0.0.0.0 --chain-id 43113 >/dev/null
docker network connect p3e2e_default anvil
for _ in $(seq 1 20); do
  curl -s -m 2 -X POST -H "Content-Type: application/json" \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' http://localhost:8545 | grep -q result && break
  sleep 1
done
BIN=$(tr -d '\r\n ' < services/blockchain-service/internal/contract/testdata/AssetRegistry.bin)
# Anvil dev account #0: public test key, deploys AssetRegistry to 0x5FbDB2315678afecb367f032d93F642f64180aa3
MSYS_NO_PATHCONV=1 docker run --rm --network p3e2e_default --entrypoint cast ghcr.io/foundry-rs/foundry:latest send \
  --rpc-url http://anvil:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --create "$BIN" "constructor(address)" 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 | grep -E "contractAddress|^status"
if docker inspect p3e2e-blockchain-service-1 >/dev/null 2>&1; then docker restart p3e2e-blockchain-service-1 >/dev/null; fi
echo "e2e-reset: done"
