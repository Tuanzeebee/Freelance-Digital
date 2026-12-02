#!/usr/bin/env bash
# Regression check: Caddy must never write a bearer secret carried in a URL into its logs.
# Runs the real Caddyfile in the production image with no upstream, so every proxied request
# fails and lands in Caddy's error log (http.log.error, which records the request URI), then
# looks for the secrets. Covers the preview key (?s=, PE-1 Part C), download tokens, dispute
# evidence links, KYC handoff tokens and the OAuth callback's code/state.
#
#   bash scripts/check-caddy-log-redaction.sh        exit 0 clean, 1 a secret leaked, 2 could not run
set -uo pipefail
cd "$(dirname "$0")/.."

CF=infrastructure/docker/caddy/Caddyfile
IMAGE=$(grep -oE 'caddy:[0-9][^[:space:]]*' docker-compose.prod.yml | head -1)
NAME=prova-caddy-log-check
PORT=${CADDY_CHECK_PORT:-18480}
SECRET="LEAKCHECK$(date +%s)0123456789abcdefghijklmnopqrstuvwx"
AID=11111111-2222-4333-8444-555555555555
PID=66666666-7777-4888-8999-000000000000

docker rm -f "$NAME" >/dev/null 2>&1
dir=$(cd "$(dirname "$CF")" && (pwd -W 2>/dev/null || pwd))
if ! MSYS_NO_PATHCONV=1 docker run -d --name "$NAME" -p "$PORT:80" \
  -e PUBLIC_WEB_HOST=:80 -e MINIO_PUBLIC_ENDPOINT=:81 -e ACME_EMAIL=check@example.invalid \
  -v "$dir/Caddyfile:/etc/caddy/Caddyfile:ro" "$IMAGE" >/dev/null; then
  echo "could not start $IMAGE"; exit 2
fi
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null -m 2 "http://localhost:$PORT/" && break; sleep 1; done

urls=(
  "/api/v1/assets/$AID/previews/$PID/pages/1/lg?s=$SECRET"
  "/api/v1/assets/$AID/previews/$PID/candidates/0?x=1&s=$SECRET&y=2"
  "/api/v1/downloads/$SECRET"
  "/api/v1/downloads/$SECRET?attempt=2"
  "/api/v1/evidence-links/$SECRET"
  "/api/v1/kyc/handoff/$SECRET"
  "/api/v1/kyc/handoff/$SECRET/selfie"
  "/api/v1/auth/oauth/google/callback?state=$SECRET&code=4/0Ab$SECRET&scope=email"   # Google codes contain /
)
for u in "${urls[@]}"; do curl -s -o /dev/null -m 15 "http://localhost:$PORT$u"; done
sleep 1
logs=$(docker logs "$NAME" 2>&1)
errors=$(grep -c '"http.log.error' <<<"$logs")

if [ "$errors" -lt "${#urls[@]}" ]; then
  echo "only $errors error log lines for ${#urls[@]} requests: the check did not exercise the logger"; exit 2
fi
if grep -q "$SECRET" <<<"$logs"; then
  echo "LEAK: a URL secret is in Caddy's logs:"
  grep "$SECRET" <<<"$logs" | grep -oE '"uri":"[^"]*"' | head -5
  exit 1
fi
# the filter must not eat what is not a secret
for keep in 'candidates/0?x=1&s=REDACTED&y=2' 'downloads/REDACTED?attempt=2' 'kyc/handoff/REDACTED/selfie' 'code=REDACTED&scope=email'; do
  if ! grep -qF "$keep" <<<"$logs"; then echo "over-redacted or changed: expected $keep in the log"; exit 1; fi
done
echo "clean: $errors error log lines, no URL secret; sample:"
grep -oE '"uri":"[^"]*"' <<<"$logs" | head -3
