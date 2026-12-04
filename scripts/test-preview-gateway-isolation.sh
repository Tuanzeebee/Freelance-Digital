#!/usr/bin/env bash
# Isolation check for preview-gateway (PE-2 Part B, ADR-065) on a running stack. From inside the
# gateway's network namespace only MinIO may answer: no Postgres, Redis, RabbitMQ, asset-service,
# api-gateway, asset-worker or renderer (by name or by IP), no cloud metadata, no Internet, no DNS.
# Its MinIO user may read asset-previews/site/* and nothing else (no list, no write, no other
# bucket). The container must be read-only, drop every capability, have no-new-privileges, 64 pids,
# 128 MiB, half a CPU, sit only on the internal "preview" network, and carry no secret but its label
# key and its storage user.
#
#   bash scripts/test-preview-gateway-isolation.sh [compose project]   (default p3e2e)
#   exit 0 isolated, 1 a check failed, 2 could not run
set -uo pipefail
P=${1:-p3e2e}
GW=$P-preview-gateway-1
BOX=busybox:1.36
MC=pgsty/mc:RELEASE.2026-09-16T00-00-00Z
fail=0
ok() { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; fail=1; }

docker inspect "$GW" >/dev/null 2>&1 || { echo "no container $GW"; exit 2; }
in_gw() { MSYS_NO_PATHCONV=1 docker run --rm --network "container:$GW" "$BOX" sh -c "$1" >/dev/null 2>&1; }

echo "network (from inside $GW):"
for target in postgres:5432 redis:6379 rabbitmq:5672 asset-service:8082 api-gateway:8080 asset-worker:8083 pdf-renderer:8090 office-renderer:8095 meilisearch:7700 clamav:3310; do
  name=${target%:*} port=${target#*:}
  if in_gw "nc -z -w 3 $name $port"; then bad "reaches $target by name"; else ok "no route to $target by name"; fi
  ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$P-$name-1" 2>/dev/null | awk '{print $1}')
  if [ -n "$ip" ]; then
    if in_gw "nc -z -w 3 $ip $port"; then bad "reaches $target at $ip"; else ok "no route to $target at $ip"; fi
  fi
done
for target in 169.254.169.254:80 1.1.1.1:443 8.8.8.8:53; do
  if in_gw "nc -z -w 3 ${target%:*} ${target#*:}"; then bad "reaches $target"; else ok "no route to $target"; fi
done
if in_gw "nslookup example.com"; then bad "resolves example.com"; else ok "no DNS for the Internet"; fi
if in_gw "nc -z -w 3 minio 9000"; then ok "reaches minio:9000 (its one dependency)"; else bad "cannot reach minio"; fi

echo "container ($GW):"
cfg=$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.SecurityOpt}}|{{.HostConfig.PidsLimit}}|{{.HostConfig.Memory}}|{{.HostConfig.NanoCpus}}|{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$GW")
IFS='|' read -r ro caps secopt pids mem cpus nets <<<"$cfg"
[ "$ro" = true ] && ok "read-only root filesystem" || bad "root filesystem writable"
[[ "$caps" == *'"ALL"'* ]] && ok "cap_drop ALL" || bad "capabilities kept: $caps"
[[ "$secopt" == *no-new-privileges* ]] && ok "no-new-privileges" || bad "security_opt: $secopt"
[ "$pids" = 64 ] && ok "pids_limit 64" || bad "pids_limit $pids"
[ "$mem" = $((128 * 1024 * 1024)) ] && ok "memory 128 MiB" || bad "memory $mem"
[ "$cpus" = 500000000 ] && ok "0.5 CPU" || bad "nano cpus $cpus"
[ "$(echo $nets)" = "${P}_preview" ] && ok "only on ${P}_preview" || bad "networks: $nets"
[ "$(docker network inspect -f '{{.Internal}}' "${P}_preview")" = true ] && ok "${P}_preview is internal" || bad "${P}_preview is not internal"
status=$(MSYS_NO_PATHCONV=1 docker run --rm --pid "container:$GW" "$BOX" sh -c 'grep -E "^(Uid|CapEff|NoNewPrivs):" /proc/1/status' 2>/dev/null)
echo "$status" | grep -q "CapEff:[[:space:]]*0000000000000000" && ok "no effective capability" || bad "capabilities: $(echo "$status" | grep CapEff)"
echo "$status" | grep -q "NoNewPrivs:[[:space:]]*1" && ok "NoNewPrivs" || bad "NoNewPrivs: $(echo "$status" | grep NoNewPrivs)"
echo "$status" | grep -qE "Uid:[[:space:]]+0[[:space:]]" && bad "runs as root" || ok "not root ($(echo "$status" | grep Uid | awk '{print $2}'))"
envs=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$GW")
names=$(echo "$envs" | cut -d= -f1)
leaked=$(echo "$names" | grep -iE "DATABASE|RABBIT|REDIS|KEK|EVIDENCE|RECEIPT|JWT|HMAC|PRIVY|STRIPE|ROOT|PASSWORD|TOKEN" || true)
[ -z "$leaked" ] && ok "only its own keys in the environment ($(echo $names | tr '\n' ' '))" || bad "environment carries: $leaked"

echo "storage user (MINIO_ACCESS_KEY of $GW):"
user=$(echo "$envs" | sed -n 's/^MINIO_ACCESS_KEY=//p') pass=$(echo "$envs" | sed -n 's/^MINIO_SECRET_KEY=//p')
mcg() { MSYS_NO_PATHCONV=1 docker run --rm --network "${P}_preview" -e "MC_HOST_g=http://$user:$pass@minio:9000" --entrypoint sh "$MC" -c "$1" 2>&1; }
probe="site/isolation-check-$$"
MSYS_NO_PATHCONV=1 docker run --rm --network "${P}_default" --entrypoint sh "$MC" -c \
  "mc alias set r http://minio:9000 \$0 \$1 >/dev/null && echo probe | mc pipe r/asset-previews/$probe >/dev/null" \
  "$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$P-minio-1" | sed -n 's/^MINIO_ROOT_USER=//p')" \
  "$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$P-minio-1" | sed -n 's/^MINIO_ROOT_PASSWORD=//p')"
mcg "mc cat g/asset-previews/$probe" | grep -q '^probe$' && ok "reads asset-previews/site/*" || bad "cannot read asset-previews/site/*"
for c in "mc ls g/asset-previews/" "mc ls g/" "mc cat g/asset-media/x" "mc cat g/asset-originals/x" "mc ls g/asset-originals/" \
         "echo x | mc pipe g/asset-previews/$probe-w" "echo x | mc pipe g/asset-previews/other" "mc rm g/asset-previews/$probe"; do
  out=$(mcg "$c")
  echo "$out" | grep -qiE "denied|insufficient permissions" && ok "refused: $c" || bad "not refused: $c -> $(echo "$out" | head -1)"
done
MSYS_NO_PATHCONV=1 docker run --rm --network "${P}_default" --entrypoint sh "$MC" -c \
  "mc alias set r http://minio:9000 \$0 \$1 >/dev/null && mc rm r/asset-previews/$probe >/dev/null" \
  "$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$P-minio-1" | sed -n 's/^MINIO_ROOT_USER=//p')" \
  "$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$P-minio-1" | sed -n 's/^MINIO_ROOT_PASSWORD=//p')"

echo "the allowed paths:"
if MSYS_NO_PATHCONV=1 docker run --rm --network "${P}_preview" "$BOX" wget -q -T 5 -O - http://preview-gateway:9096/health 2>/dev/null | grep -q ok; then
  ok "preview network -> preview-gateway:9096/health"
else
  bad "preview-gateway health not reachable on the preview network"
fi

[ $fail = 0 ] && echo "ISOLATED" || echo "NOT ISOLATED"
exit $fail
