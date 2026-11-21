#!/usr/bin/env bash
# MCP end-to-end (ADR-060 plan B7) on an isolated compose project:
#   bash services/mcp-server/test/e2e/run.sh          # build, start, test (stack kept for reruns)
#   bash services/mcp-server/test/e2e/run.sh down     # remove the stack and its volumes
# Receipt keys are generated per run (never committed). Images are built one at a time.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../../.." && (pwd -W 2>/dev/null || pwd))
cd "$root"
dc=(docker compose -p mcpe2e -f docker-compose.yml -f services/mcp-server/test/e2e/compose.e2e.yml)
if [ "${1:-}" = down ]; then GEN_RECEIPT_SIGNING_KEY=x GEN_RECEIPT_PUBLIC_KEYS=x "${dc[@]}" down -v; exit 0; fi
eval "$(bash scripts/gen-receipt-key.sh --print | sed 's/^/export /; s/=\(.*\)$/='"'"'\1'"'"'/')"
apps=(user-service billing-service job-service mcp-server api-gateway)
if [ "${SKIP_BUILD:-}" != 1 ]; then for s in "${apps[@]}"; do "${dc[@]}" build "$s"; done; fi
"${dc[@]}" up -d postgres redis rabbitmq mailhog minio
"${dc[@]}" up -d --no-deps migrate minio-init 2>/dev/null || "${dc[@]}" up -d migrate minio-init
"${dc[@]}" up -d --no-deps user-service billing-service job-service mcp-server
"${dc[@]}" up -d --no-deps api-gateway
export MSYS_NO_PATHCONV=1
ready='for u in http://api-gateway:8080 http://user-service:8081 http://billing-service:8089 http://job-service:8088 http://mcp-server:8090; do curl -fsS $u/health >/dev/null || exit 1; done'
for _ in $(seq 60); do
  docker run --rm --network mcpe2e_default --entrypoint sh curlimages/curl:8.11.1 -c "$ready" >/dev/null 2>&1 && break
  sleep 2
done
for _ in $(seq 60); do # the test plays ai-service through the management API
  docker run --rm --network mcpe2e_default curlimages/curl:8.11.1 -fsS -u guest:guest http://rabbitmq:15672/api/overview >/dev/null 2>&1 && break
  sleep 2
done
docker run --rm --network mcpe2e_default -v "$root:/src" -v gomodcache:/go/pkg/mod -w /src/services/mcp-server \
  -e GOTOOLCHAIN=local -e E2E_GATEWAY=http://api-gateway:8080 -e E2E_MAILHOG=http://mailhog:8025 \
  -e E2E_RABBIT=http://rabbitmq:15672 golang:1.26-alpine go test -tags e2e -count=1 -v ./test/e2e/
