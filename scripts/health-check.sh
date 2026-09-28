#!/usr/bin/env bash
# Health-check every Freelance Digital service via its /health endpoint.
#
# Usage:
#   scripts/health-check.sh                     # uses default compose project
#   COMPOSE_PROJECT=freelance-staging scripts/health-check.sh
#   HOST=10.0.0.5 scripts/health-check.sh       # remote host
#
# Exit code: 0 if every service returns 2xx within RETRIES * SLEEP_SECONDS,
# 1 otherwise. Designed to be called from Jenkins (`make health`) and locally.

set -euo pipefail

HOST="${HOST:-localhost}"
RETRIES="${RETRIES:-12}"
SLEEP_SECONDS="${SLEEP_SECONDS:-5}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-3}"

# service:port — keep in sync with docker-compose.yml.
SERVICES=(
  "web:3000"
  "api-gateway:8080"
  "user-service:8081"
  "asset-service:8082"
  "blockchain-service:8083"
  "ai-service:8084"
  "notification-service:8085"
  "escrow-service:8086"
)

fail=0

check() {
  local name="${1%%:*}"
  local port="${1##*:}"
  local url="http://${HOST}:${port}/health"

  for (( i=1; i<=RETRIES; i++ )); do
    if curl --silent --show-error --fail --max-time "${TIMEOUT_SECONDS}" "${url}" >/dev/null 2>&1; then
      printf "  [OK]   %-22s %s\n" "${name}" "${url}"
      return 0
    fi
    if (( i < RETRIES )); then
      sleep "${SLEEP_SECONDS}"
    fi
  done

  printf "  [FAIL] %-22s %s (after %d attempts)\n" "${name}" "${url}" "${RETRIES}"
  return 1
}

echo "Health-checking Freelance Digital services on ${HOST} ..."
for svc in "${SERVICES[@]}"; do
  if ! check "${svc}"; then
    fail=1
  fi
done

if (( fail )); then
  echo
  echo "One or more services failed health check."
  exit 1
fi

echo "All services healthy."
