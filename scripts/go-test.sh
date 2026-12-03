#!/usr/bin/env bash
# Run one Go service's tests against a throwaway Postgres, never the dev stack's database.
#   scripts/go-test.sh billing-service ./... -cover
#   WITH_RABBIT=1 scripts/go-test.sh notification-service ./internal/queue
#   WITH_REDIS=1 scripts/go-test.sh asset-service ./internal/redisx
# Tests run in golang:1.26-alpine (AppControl blocks test binaries on the Windows host). The
# database lives in tmpfs and is removed on exit, with user-service's migrations applied first
# like CI (other services reference its accounts), then the service's own.
set -euo pipefail
svc=${1:?usage: scripts/go-test.sh <service> [go test args...]}
shift
[ $# -gt 0 ] || set -- ./...
root=$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))
[ -d "$root/services/$svc" ] || { echo "no such service: $svc" >&2; exit 2; }
id="fd-gotest-$$"
export MSYS_NO_PATHCONV=1

cleanup() { docker rm -f "$id-pg" "$id-mq" "$id-rd" >/dev/null 2>&1 || true; docker network rm "$id" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker network create "$id" >/dev/null
docker run -d --name "$id-pg" --network "$id" --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=t postgres:16-alpine >/dev/null
rabbit=()
if [ "${WITH_RABBIT:-}" = 1 ]; then
  docker run -d --name "$id-mq" --network "$id" rabbitmq:3.13-alpine >/dev/null
  rabbit=(-e "TEST_RABBITMQ_URL=amqp://guest:guest@$id-mq:5672/")
fi
until docker exec "$id-pg" pg_isready -U postgres -d t >/dev/null 2>&1; do sleep 1; done
redis=()
if [ "${WITH_REDIS:-}" = 1 ]; then
  docker run -d --name "$id-rd" --network "$id" redis:7-alpine >/dev/null
  redis=(-e "TEST_REDIS_URL=redis://$id-rd:6379/0")
  until docker exec "$id-rd" redis-cli ping >/dev/null 2>&1; do sleep 1; done
fi
if [ "${WITH_RABBIT:-}" = 1 ]; then
  until docker exec "$id-mq" rabbitmq-diagnostics -q check_port_connectivity >/dev/null 2>&1; do sleep 2; done
fi

db="postgres://postgres:pg@$id-pg:5432/t?sslmode=disable"
for s in user-service "$svc"; do
  [ -d "$root/services/$s/migrations" ] || continue
  docker run --rm --network "$id" -v "$root/services/$s/migrations:/migrations:ro" migrate/migrate:v4.18.1 \
    -path=/migrations -database "$db&x-migrations-table=${s//-/_}_schema_migrations" up >/dev/null 2>&1 || { echo "migrate failed: $s" >&2; exit 1; }
  [ "$s" = "$svc" ] && break
done

docker run --rm --network "$id" -v "$root:/src" -v gomodcache:/go/pkg/mod -w "/src/services/$svc" \
  -e GOTOOLCHAIN=local -e GOFLAGS=-mod=mod -e "TEST_DATABASE_URL=$db" "${rabbit[@]}" "${redis[@]}" \
  golang:1.26-alpine go test -p 1 -count=1 "$@"
