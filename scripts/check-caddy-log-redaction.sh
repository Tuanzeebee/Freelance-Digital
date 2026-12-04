#!/usr/bin/env bash
# Regression check: Caddy must never write a bearer secret carried in a URL into its logs.
# Runs the real Caddyfile in the production image with no upstream, so every proxied request
# fails and lands in Caddy's error log (http.log.error, which records the request URI), then
# looks for the secrets. Covers the preview key (?s=, PE-1 Part C), download tokens, dispute
# evidence links, KYC handoff tokens and the OAuth callback's code/state.
# PE-2 (ADR-065): also enables the site-preview block with a throwaway self-signed certificate
# (made at run time, never stored) and sends a session label in SNI, Host and Origin: the label is
# a bearer secret too and must not reach the log either.
#
#   bash scripts/check-caddy-log-redaction.sh        exit 0 clean, 1 a secret leaked, 2 could not run
set -uo pipefail
cd "$(dirname "$0")/.."

CF=infrastructure/docker/caddy/Caddyfile
SITE=infrastructure/docker/caddy/preview-site.caddy
IMAGE=$(grep -oE 'caddy:[0-9][^[:space:]]*' docker-compose.prod.yml | head -1)
GO_IMAGE=golang:1.26-alpine
NAME=prova-caddy-log-check
PORT=${CADDY_CHECK_PORT:-18480}
TLS_PORT=${CADDY_CHECK_TLS_PORT:-18443}
SECRET="LEAKCHECK$(date +%s)0123456789abcdefghijklmnopqrstuvwx"
AID=11111111-2222-4333-8444-555555555555
PID=66666666-7777-4888-8999-000000000000
# a session label: 58 characters of lowercase base32, like internal/site.NewLabel
LABEL=$(printf 'leakcheck%049d' "$(date +%s)" | tr '0-9' 'a-j')
PDOMAIN=preview.test

docker rm -f "$NAME" >/dev/null 2>&1
tls=$(mktemp -d)
trap 'docker rm -f "$NAME" >/dev/null 2>&1; rm -rf "$tls"' EXIT
host_path() { (cd "$1" && (pwd -W 2>/dev/null || pwd)); }
tdir=$(host_path "$tls")
# the enable step of docs/runbooks/deploy.md: certificate, key and the one-line site.caddy
if ! MSYS_NO_PATHCONV=1 docker run --rm -v "$tdir:/out" -w /out "$GO_IMAGE" sh -c \
  "go run /usr/local/go/src/crypto/tls/generate_cert.go --host '*.$PDOMAIN' --ecdsa-curve P256 >/dev/null 2>&1 \
   && mv cert.pem origin.pem && mv key.pem origin.key && chmod 644 origin.pem origin.key"; then
  echo "could not make the test certificate with $GO_IMAGE"; exit 2
fi
echo 'import /etc/caddy/preview-site.caddy' > "$tls/site.caddy"

dir=$(host_path "$(dirname "$CF")")
if ! MSYS_NO_PATHCONV=1 docker run -d --name "$NAME" -p "$PORT:80" -p "$TLS_PORT:443" \
  -e PUBLIC_WEB_HOST=:80 -e MINIO_PUBLIC_ENDPOINT=:81 -e ACME_EMAIL=check@example.invalid -e PREVIEW_SITE_DOMAIN=$PDOMAIN \
  -v "$dir/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$dir/$(basename "$SITE"):/etc/caddy/preview-site.caddy:ro" \
  -v "$tdir:/etc/caddy/preview-tls:ro" "$IMAGE" >/dev/null; then
  echo "could not start $IMAGE"; exit 2
fi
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
# a site-preview request as the sandboxed iframe sends it: label in SNI, Host and Origin
code=$(curl -sk -o /dev/null -w '%{http_code}' -m 15 --resolve "$LABEL.$PDOMAIN:$TLS_PORT:127.0.0.1" \
  -H "Origin: https://$LABEL.$PDOMAIN" -H "Referer: https://$LABEL.$PDOMAIN/index.html" "https://$LABEL.$PDOMAIN:$TLS_PORT/app.js")
sleep 1
logs=$(docker logs "$NAME" 2>&1)
errors=$(grep -c '"http.log.error' <<<"$logs")

if [ "$code" != "502" ]; then
  echo "the site-preview block did not answer (HTTP $code, want 502 with no preview-gateway): is it loaded?"; exit 2
fi
if [ "$errors" -lt "$(( ${#urls[@]} + 1 ))" ]; then
  echo "only $errors error log lines for $(( ${#urls[@]} + 1 )) requests: the check did not exercise the logger"; exit 2
fi
if grep -q "$SECRET" <<<"$logs"; then
  echo "LEAK: a URL secret is in Caddy's logs:"
  grep "$SECRET" <<<"$logs" | grep -oE '"uri":"[^"]*"' | head -5
  exit 1
fi
if grep -q "$LABEL" <<<"$logs"; then
  echo "LEAK: a site-preview session label is in Caddy's logs:"
  grep -oE "\"[a-zA-Z_]*\":\[?\"[^\"]*$LABEL[^\"]*\"" <<<"$logs" | sort -u | head -5
  exit 1
fi
# the filter must not eat what is not a secret
for keep in 'candidates/0?x=1&s=REDACTED&y=2' 'downloads/REDACTED?attempt=2' 'kyc/handoff/REDACTED/selfie' 'code=REDACTED&scope=email' "REDACTED.$PDOMAIN"; do
  if ! grep -qF "$keep" <<<"$logs"; then echo "over-redacted or changed: expected $keep in the log"; exit 1; fi
done
echo "clean: $errors error log lines, no URL secret and no session label; sample:"
grep -oE '"uri":"[^"]*"' <<<"$logs" | head -3
grep -oE '"host":"[^"]*"' <<<"$logs" | sort -u | head -3
