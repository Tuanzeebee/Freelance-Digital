#!/usr/bin/env bash
# Isolation check for pdf-renderer (PE-1 Part D, spec §9.5) on a running stack. From inside the
# renderer's network namespace nothing but asset-worker's side of the "render" network may answer:
# no Postgres, Redis, MinIO or RabbitMQ (by name or by IP), no cloud metadata, no Internet, no DNS.
# The container must be read-only, drop every capability, have no-new-privileges, 64 pids, 768 MiB,
# half a CPU and no secret in its environment; asset-worker must reach its /health.
#
#   bash scripts/test-pdf-renderer-isolation.sh [compose project]   (default p3e2e)
#   exit 0 isolated, 1 a check failed, 2 could not run
set -uo pipefail
P=${1:-p3e2e}
PR=$P-pdf-renderer-1
WORKER=$P-asset-worker-1
BOX=busybox:1.36
fail=0
ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; fail=1; }

docker inspect "$PR" >/dev/null 2>&1 || { echo "no container $PR"; exit 2; }
docker inspect "$WORKER" >/dev/null 2>&1 || { echo "no container $WORKER"; exit 2; }
in_renderer() { MSYS_NO_PATHCONV=1 docker run --rm --network "container:$PR" "$BOX" sh -c "$1" >/dev/null 2>&1; }

echo "network (from inside $PR):"
for target in postgres:5432 redis:6379 minio:9000 rabbitmq:5672 asset-service:8082 api-gateway:8080; do
  name=${target%:*} port=${target#*:}
  if in_renderer "nc -z -w 3 $name $port"; then bad "reaches $target by name"; else ok "no route to $target by name"; fi
  ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$P-$name-1" 2>/dev/null | awk '{print $1}')
  if [ -n "$ip" ]; then
    if in_renderer "nc -z -w 3 $ip $port"; then bad "reaches $target at $ip"; else ok "no route to $target at $ip"; fi
  fi
done
for target in 169.254.169.254:80 1.1.1.1:443 8.8.8.8:53; do
  if in_renderer "nc -z -w 3 ${target%:*} ${target#*:}"; then bad "reaches $target"; else ok "no route to $target"; fi
done
if in_renderer "nslookup example.com"; then bad "resolves example.com"; else ok "no DNS for the Internet"; fi

echo "container ($PR):"
cfg=$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.SecurityOpt}}|{{.HostConfig.PidsLimit}}|{{.HostConfig.Memory}}|{{.HostConfig.NanoCpus}}|{{.Config.User}}|{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$PR")
IFS='|' read -r ro caps secopt pids mem cpus user nets <<<"$cfg"
[ "$ro" = true ] && ok "read-only root filesystem" || bad "root filesystem writable"
[[ "$caps" == *'"ALL"'* ]] && ok "cap_drop ALL" || bad "capabilities kept: $caps"
[[ "$secopt" == *no-new-privileges* ]] && ok "no-new-privileges" || bad "security_opt: $secopt"
[ "$pids" = 64 ] && ok "pids_limit 64" || bad "pids_limit $pids"
[ "$mem" = $((768 * 1024 * 1024)) ] && ok "memory 768 MiB" || bad "memory $mem"
[ "$cpus" = 500000000 ] && ok "0.5 CPU" || bad "nano cpus $cpus"
[ "$(echo $nets)" = "${P}_render" ] && ok "only on ${P}_render" || bad "networks: $nets"
[ "$(docker network inspect -f '{{.Internal}}' "${P}_render")" = true ] && ok "${P}_render is internal" || bad "${P}_render is not internal"
status=$(MSYS_NO_PATHCONV=1 docker run --rm --pid "container:$PR" "$BOX" sh -c 'grep -E "^(Uid|CapEff|NoNewPrivs):" /proc/1/status' 2>/dev/null)
echo "$status" | grep -q "CapEff:[[:space:]]*0000000000000000" && ok "PID 1 has no effective capability" || bad "PID 1 capabilities: $(echo "$status" | grep CapEff)"
echo "$status" | grep -q "NoNewPrivs:[[:space:]]*1" && ok "PID 1 NoNewPrivs" || bad "PID 1 NoNewPrivs: $(echo "$status" | grep NoNewPrivs)"
echo "$status" | grep -qE "Uid:[[:space:]]+0[[:space:]]" && bad "PID 1 runs as root" || ok "PID 1 not root ($(echo "$status" | grep Uid | awk '{print $2}'))"
env=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$PR" | cut -d= -f1)
leaked=$(echo "$env" | grep -iE "SECRET|PASSWORD|TOKEN|_KEY|KEK|DATABASE|RABBIT|REDIS|MINIO|S3_|AWS" || true)
[ -z "$leaked" ] && ok "no secret in the environment ($(echo $env | tr '\n' ' '))" || bad "environment carries: $leaked"

echo "the one allowed path:"
if MSYS_NO_PATHCONV=1 docker run --rm --network "container:$WORKER" "$BOX" wget -q -T 5 -O - http://pdf-renderer:8090/health 2>/dev/null | grep -q ok; then
  ok "asset-worker -> pdf-renderer:8090/health"
else
  bad "asset-worker cannot reach pdf-renderer"
fi

[ $fail = 0 ] && echo "ISOLATED" || echo "NOT ISOLATED"
exit $fail
