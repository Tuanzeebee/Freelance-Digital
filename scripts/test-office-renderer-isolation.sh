#!/usr/bin/env bash
# Isolation check for office-renderer (PE-2 Part A, ADR-065) on a running stack; same checks as
# scripts/test-pdf-renderer-isolation.sh. From inside the renderer's network namespace nothing but
# asset-worker's side of the "office" network may answer: no Postgres, Redis, MinIO or RabbitMQ (by
# name or by IP), no pdf-renderer, no cloud metadata, no Internet, no DNS. The container must be
# read-only with noexec tmpfs, run init, drop every capability, have no-new-privileges, 64 pids,
# 1 GiB, half a CPU and no secret in its environment; asset-worker must reach its /health.
#
#   bash scripts/test-office-renderer-isolation.sh [compose project]   (default p3e2e)
#   exit 0 isolated, 1 a check failed, 2 could not run
set -uo pipefail
P=${1:-p3e2e}
PR=$P-office-renderer-1
WORKER=$P-asset-worker-1
BOX=busybox:1.36
fail=0
ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; fail=1; }

docker inspect "$PR" >/dev/null 2>&1 || { echo "no container $PR"; exit 2; }
docker inspect "$WORKER" >/dev/null 2>&1 || { echo "no container $WORKER"; exit 2; }
in_renderer() { MSYS_NO_PATHCONV=1 docker run --rm --network "container:$PR" "$BOX" sh -c "$1" >/dev/null 2>&1; }

echo "network (from inside $PR):"
for target in postgres:5432 redis:6379 minio:9000 rabbitmq:5672 asset-service:8082 api-gateway:8080 pdf-renderer:8090; do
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
cfg=$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.SecurityOpt}}|{{.HostConfig.PidsLimit}}|{{.HostConfig.Memory}}|{{.HostConfig.NanoCpus}}|{{.HostConfig.Init}}|{{json .HostConfig.Tmpfs}}|{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$PR")
IFS='|' read -r ro caps secopt pids mem cpus init tmpfs nets <<<"$cfg"
[ "$ro" = true ] && ok "read-only root filesystem" || bad "root filesystem writable"
[[ "$caps" == *'"ALL"'* ]] && ok "cap_drop ALL" || bad "capabilities kept: $caps"
[[ "$secopt" == *no-new-privileges* ]] && ok "no-new-privileges" || bad "security_opt: $secopt"
[ "$pids" = 64 ] && ok "pids_limit 64" || bad "pids_limit $pids"
[ "$mem" = $((1024 * 1024 * 1024)) ] && ok "memory 1 GiB" || bad "memory $mem"
[ "$cpus" = 500000000 ] && ok "0.5 CPU" || bad "nano cpus $cpus"
[ "$init" = true ] && ok "init reaps orphans" || bad "no init"
mounts=$(docker exec "$PR" cat /proc/mounts 2>/dev/null || MSYS_NO_PATHCONV=1 docker run --rm --pid "container:$PR" "$BOX" cat /proc/1/mounts)
for m in /work /tmp; do
  echo "$mounts" | grep -E " $m tmpfs " | grep -q noexec && ok "$m tmpfs noexec" || bad "$m not a noexec tmpfs: $tmpfs"
done
[ "$(echo $nets)" = "${P}_office" ] && ok "only on ${P}_office" || bad "networks: $nets"
[ "$(docker network inspect -f '{{.Internal}}' "${P}_office")" = true ] && ok "${P}_office is internal" || bad "${P}_office is not internal"
# PID 1 is init; the server is the process named office-renderer.
status=$(MSYS_NO_PATHCONV=1 docker run --rm --pid "container:$PR" "$BOX" sh -c 'for p in /proc/[0-9]*; do grep -q "^Name:.*office-rend" $p/status 2>/dev/null && grep -E "^(Uid|CapEff|NoNewPrivs):" $p/status && break; done' 2>/dev/null)
echo "$status" | grep -q "CapEff:[[:space:]]*0000000000000000" && ok "server has no effective capability" || bad "server capabilities: $(echo "$status" | grep CapEff)"
echo "$status" | grep -q "NoNewPrivs:[[:space:]]*1" && ok "server NoNewPrivs" || bad "server NoNewPrivs: $(echo "$status" | grep NoNewPrivs)"
echo "$status" | grep -qE "Uid:[[:space:]]+0[[:space:]]" && bad "server runs as root" || ok "server not root ($(echo "$status" | grep Uid | awk '{print $2}'))"
env=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$PR" | cut -d= -f1)
leaked=$(echo "$env" | grep -iE "SECRET|PASSWORD|TOKEN|_KEY|KEK|DATABASE|RABBIT|REDIS|MINIO|S3_|AWS" || true)
[ -z "$leaked" ] && ok "no secret in the environment ($(echo $env | tr '\n' ' '))" || bad "environment carries: $leaked"

echo "the one allowed path:"
if MSYS_NO_PATHCONV=1 docker run --rm --network "container:$WORKER" "$BOX" wget -q -T 5 -O - http://office-renderer:8095/health 2>/dev/null | grep -q ok; then
  ok "asset-worker -> office-renderer:8095/health"
else
  bad "asset-worker cannot reach office-renderer"
fi

[ $fail = 0 ] && echo "ISOLATED" || echo "NOT ISOLATED"
exit $fail
