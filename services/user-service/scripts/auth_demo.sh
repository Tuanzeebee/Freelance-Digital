#!/usr/bin/env bash
# CHECKPOINT 2 demo — full email-auth flow against a locally running stack:
#   docker compose up -d postgres redis rabbitmq mailhog user-service
# Requires: curl, grep, sed. OTP is read from Mailhog's API.
set -euo pipefail

BASE="${BASE:-http://localhost:8081/api/v1}"
MAILHOG="${MAILHOG:-http://localhost:8025}"
EMAIL="demo$(date +%s)@example.com"
PASS="Sup3r-secret-pass!"

say()  { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mFAIL: %s\033[0m\n' "$*"; exit 1; }

say "1. Register ($EMAIL) → expect 202"
code=$(curl -s -o /tmp/reg.json -w '%{http_code}' -X POST "$BASE/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
[ "$code" = "202" ] || fail "register returned $code: $(cat /tmp/reg.json)"
echo "202 Accepted"

say "2. Read OTP from Mailhog"
sleep 1
# The OTP sits in the mail body right after ": " — anchor on that so the
# 6-digit regex can't match timestamps elsewhere in the JSON envelope.
OTP=$(curl -s --get "$MAILHOG/api/v2/search" \
  --data-urlencode "kind=to" --data-urlencode "query=$EMAIL" \
  | grep -oE ': [0-9]{6}' | grep -oE '[0-9]{6}' | head -1 || true)
[ -n "$OTP" ] || fail "no OTP found in Mailhog for $EMAIL"
echo "OTP = $OTP"

say "3. Verify email → expect 200"
code=$(curl -s -o /tmp/verify.json -w '%{http_code}' -X POST "$BASE/auth/verify-email" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"otp\":\"$OTP\"}")
[ "$code" = "200" ] || fail "verify returned $code: $(cat /tmp/verify.json)"
echo "verified"

say "4. Login → expect 200 + token pair"
curl -s -X POST "$BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" > /tmp/login.json
ACCESS=$(grep -oE '"access_token":"[^"]+' /tmp/login.json | sed 's/.*://;s/"//')
REFRESH=$(grep -oE '"refresh_token":"[^"]+' /tmp/login.json | sed 's/.*://;s/"//')
[ -n "$ACCESS" ] && [ -n "$REFRESH" ] || fail "login did not return tokens: $(cat /tmp/login.json)"
echo "access + refresh received"

say "5. GET /me with access token → expect 200"
code=$(curl -s -o /tmp/me.json -w '%{http_code}' "$BASE/me" -H "Authorization: Bearer $ACCESS")
[ "$code" = "200" ] || fail "/me returned $code: $(cat /tmp/me.json)"
grep -q "$EMAIL" /tmp/me.json && echo "/me OK"

say "6. Refresh (rotation) → expect 200 + NEW refresh token"
curl -s -X POST "$BASE/auth/refresh" \
  -H 'Content-Type: application/json' \
  -d "{\"refresh_token\":\"$REFRESH\"}" > /tmp/refresh.json
REFRESH2=$(grep -oE '"refresh_token":"[^"]+' /tmp/refresh.json | sed 's/.*://;s/"//')
[ -n "$REFRESH2" ] && [ "$REFRESH2" != "$REFRESH" ] || fail "rotation failed: $(cat /tmp/refresh.json)"
echo "rotated"

say "7. REPLAY the old refresh token → expect 401 TOKEN_REUSED"
code=$(curl -s -o /tmp/reuse.json -w '%{http_code}' -X POST "$BASE/auth/refresh" \
  -H 'Content-Type: application/json' \
  -d "{\"refresh_token\":\"$REFRESH\"}")
[ "$code" = "401" ] || fail "reuse returned $code: $(cat /tmp/reuse.json)"
grep -q 'TOKEN_REUSED' /tmp/reuse.json || fail "expected TOKEN_REUSED: $(cat /tmp/reuse.json)"
echo "reuse detected — family revoked"

say "8. The rotated token must ALSO be dead (family revoke) → expect 401"
code=$(curl -s -o /tmp/dead.json -w '%{http_code}' -X POST "$BASE/auth/refresh" \
  -H 'Content-Type: application/json' \
  -d "{\"refresh_token\":\"$REFRESH2\"}")
[ "$code" = "401" ] || fail "family member survived: $code $(cat /tmp/dead.json)"
echo "whole family dead"

say "9. Login again, then logout → refresh must fail with 401"
curl -s -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}" > /tmp/login2.json
ACCESS=$(grep -oE '"access_token":"[^"]+' /tmp/login2.json | sed 's/.*://;s/"//')
REFRESH=$(grep -oE '"refresh_token":"[^"]+' /tmp/login2.json | sed 's/.*://;s/"//')
curl -s -X POST "$BASE/auth/logout" -H "Authorization: Bearer $ACCESS" \
  -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$REFRESH\"}" > /dev/null
code=$(curl -s -o /tmp/postlogout.json -w '%{http_code}' -X POST "$BASE/auth/refresh" \
  -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$REFRESH\"}")
[ "$code" = "401" ] || fail "refresh after logout returned $code"
echo "logout revokes refresh"

say "10. Denylisted access token must be rejected on /me → expect 401"
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/me" -H "Authorization: Bearer $ACCESS")
[ "$code" = "401" ] || fail "denylisted access token still accepted ($code)"
echo "jti denylist works"

say "11. JWKS exposes the signing key"
curl -s "${BASE%/api/v1}/.well-known/jwks.json" | grep -q '"kty":"RSA"' || fail "JWKS malformed"
echo "JWKS OK"

printf '\n\033[1;32mALL CHECKS PASSED ✔\033[0m\n'
