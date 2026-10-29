#!/usr/bin/env bash
# Server side of a deploy: .github/workflows/deploy.yml uploads releases/<sha> and runs
# this over SSH; run it by hand to redeploy or roll back (docs/runbooks/deploy.md).
#
#   scripts/deploy.sh <env> <sha>     IMAGE_REGISTRY=ghcr.io/<owner> must be set
#
# Layout under DEPLOY_ROOT (default /opt/fdasmart/<env>):
#   .env              the environment's settings and secrets (.env.production.example), never in git
#   releases/<sha>/   compose files, mounted configs and migrations of that commit
#   current           sha of the last release that passed the health check
#
# Pull failure: nothing changed, exit 1. Start or health-check failure: redeploy
# `current`, exit 1. Migrations are not rolled back (ADR-031: expand/contract only).
set -euo pipefail

env_name="${1:?usage: deploy.sh <env> <sha>}"
sha="${2:?usage: deploy.sh <env> <sha>}"
[[ "$env_name" =~ ^[a-z][a-z0-9-]*$ ]] || { echo "deploy: bad env name '$env_name'" >&2; exit 2; }
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "deploy: sha must be a full 40-character commit SHA" >&2; exit 2; }
: "${IMAGE_REGISTRY:?set IMAGE_REGISTRY (ghcr.io/<owner>)}"
root="${DEPLOY_ROOT:-/opt/fdasmart/$env_name}"
[ -f "$root/.env" ] || { echo "deploy: $root/.env missing" >&2; exit 2; }
[ -d "$root/releases/$sha" ] || { echo "deploy: $root/releases/$sha missing" >&2; exit 2; }
export IMAGE_REGISTRY

# compose <sha> <args...>: that release's compose files and images, one project per environment.
compose() {
  local s="$1"; shift
  (cd "$root/releases/$s" && IMAGE_TAG="$s" docker compose -p "freelance-$env_name" \
    -f docker-compose.yml -f docker-compose.images.yml -f docker-compose.prod.yml \
    --env-file "$root/.env" --profile full "$@")
}

# start <sha>: errexit is off inside `if`, so every step is chained.
start() {
  compose "$1" up -d --no-build --remove-orphans \
    && HOST=127.0.0.1 RETRIES="${HEALTH_RETRIES:-36}" SLEEP_SECONDS=5 bash "$root/releases/$1/scripts/health-check.sh"
}

prev=$(cat "$root/current" 2>/dev/null || true)
echo "deploy: $env_name ${prev:-<none>} -> $sha"

compose "$sha" pull --quiet || { echo "deploy: pull failed, nothing changed" >&2; exit 1; }

if start "$sha"; then
  echo "$sha" > "$root/current"
  # Keep the 5 newest releases (rollback targets) and only their images; a rollback
  # further back pulls again. Only this platform's images are touched.
  for old in $(ls -1t "$root/releases" | tail -n +6); do
    rm -rf "${root:?}/releases/$old"
    docker images --format '{{.Repository}}:{{.Tag}}' --filter "reference=$IMAGE_REGISTRY/fdasmart-*:$old" \
      | xargs -r docker rmi > /dev/null 2>&1 || true
  done
  echo "deploy: $env_name is at $sha"
  exit 0
fi

echo "deploy: $sha failed" >&2
if [ -n "$prev" ] && [ "$prev" != "$sha" ] && [ -d "$root/releases/$prev" ]; then
  echo "deploy: rolling back to $prev" >&2
  if start "$prev"; then
    echo "deploy: rolled back, $env_name is at $prev" >&2
  else
    echo "deploy: ROLLBACK FAILED, $env_name is down — see docs/runbooks/deploy.md" >&2
  fi
else
  echo "deploy: no previous release to roll back to" >&2
fi
exit 1
