#!/usr/bin/env bash
# Read-only memory snapshot of Docker containers and the Linux / WSL2 VM.
#
# Usage:
#   scripts/mem-snapshot.sh <label>             # label: letters, digits, . _ -
#   make mem LABEL=s0-idle
#   COMPOSE_PROJECT=freelance-staging scripts/mem-snapshot.sh after-deploy
#   MEM_AUDIT_DIR=/tmp/mem scripts/mem-snapshot.sh try-out
#   scripts/mem-snapshot.sh --self-test         # checks the unit parser, writes nothing
#
# Writes mem-audit/<UTC>_<label>.txt (one section per source) and appends one row
# to mem-audit/summary.tsv so runs can be compared. Never starts, stops or creates
# containers, never drops caches, never prints environment variables or container
# commands. A source that cannot be read is recorded as "UNAVAILABLE: <reason>" and
# the snapshot carries on; the exit code is non-zero only for bad usage or when the
# output cannot be written. An existing snapshot file is never overwritten.
#
# Three different memories — do not add them up:
#   containers  docker stats / cgroup, per container. docker stats MemUsage leaves
#               out inactive page cache, so it is NOT all the cache a container caused.
#   Linux VM    /proc/meminfo of the kernel this script runs on. Inside a WSL2
#               distro that kernel is the whole WSL2 VM (every distro and Docker
#               Desktop share it), i.e. what Windows shows as vmmemWSL.
#   Windows     vmmemWSL working set and Windows RAM: scripts/mem-snapshot.ps1.
#
# Windows: run it inside a WSL distro with Docker Desktop's WSL integration. Git
# Bash also works for the Docker sections, but its /proc/meminfo describes
# Windows, so the VM section is skipped there.

set -uo pipefail

PROJECT="${COMPOSE_PROJECT:-freelance-digital}"
DOCKER_TIMEOUT="${DOCKER_TIMEOUT:-30}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${MEM_AUDIT_DIR:-$ROOT/mem-audit}"

# "228.8MiB / 1GiB" style sizes (docker uses binary units) -> MiB, or NA.
AWK_MIB='
function to_mib(s,   n, u) {
  gsub(/^[ \t]+|[ \t]+$/, "", s)
  if (s !~ /^[0-9.]+[A-Za-z]*$/) return "NA"
  n = s; sub(/[A-Za-z]+$/, "", n)
  u = s; sub(/^[0-9.]+/, "", u)
  if (u == "B" || u == "")              return n / 1048576
  if (u == "KiB" || u == "kB" || u == "KB") return n / 1024
  if (u == "MiB" || u == "MB")          return n + 0
  if (u == "GiB" || u == "GB")          return n * 1024
  if (u == "TiB" || u == "TB")          return n * 1048576
  return "NA"
}'

usage() { sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

self_test() {
  local fail=0 got want input
  while IFS='|' read -r input want; do
    got=$(awk "$AWK_MIB"' { v = to_mib($0); if (v == "NA") print v; else printf "%.3f\n", v }' <<<"$input")
    if [ "$got" != "$want" ]; then echo "FAIL to_mib($input) = $got, want $want"; fail=1; fi
  done <<'EOF'
228.8MiB|228.800
1GiB|1024.000
2.254MiB|2.254
512KiB|0.500
0B|0.000
1.5GiB|1536.000
--|NA
garbage|NA
EOF
  [ "$fail" -eq 0 ] && echo "self-test OK"
  return "$fail"
}

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  --self-test) self_test; exit $? ;;
  "") echo "error: missing <label>" >&2; usage >&2; exit 2 ;;
esac
LABEL="$1"
if [[ ! "$LABEL" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "error: label may only contain letters, digits, . _ -" >&2; exit 2
fi

case "$(uname -s)" in
  Linux)
    if grep -qi microsoft /proc/version 2>/dev/null; then ENV_KIND=wsl2; else ENV_KIND=linux; fi ;;
  MINGW*|MSYS*|CYGWIN*) ENV_KIND=windows-gitbash ;;
  Darwin) ENV_KIND=macos ;;
  *) ENV_KIND=other ;;
esac

# Bounded docker call: a stopped Docker Desktop must not hang the snapshot.
if timeout --version >/dev/null 2>&1; then
  dk() { timeout "$DOCKER_TIMEOUT" docker "$@"; }
else
  dk() { docker "$@"; }
fi

DOCKER_STATE=ok
if ! command -v docker >/dev/null 2>&1; then
  DOCKER_STATE="UNAVAILABLE: docker CLI not found in PATH"
elif ! err=$(dk info --format '{{.ServerVersion}}' 2>&1 >/dev/null); then
  DOCKER_STATE="UNAVAILABLE: docker daemon not reachable: $(printf '%s' "$err" | head -1)"
fi

TS="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT_DIR" || { echo "error: cannot create $OUT_DIR" >&2; exit 1; }
FILE="$OUT_DIR/${TS}_${LABEL}.txt"
if [ -e "$FILE" ]; then echo "error: $FILE exists, not overwriting" >&2; exit 1; fi

# Values for summary.tsv, filled in by the sections below.
S_RUNNING=NA S_SUM=NA V_TOTAL=NA V_USED=NA V_ANON=NA V_CACHE=NA V_SWAP=NA

section() { printf '\n## %s\n' "$1"; }
docker_or_skip() { [ "$DOCKER_STATE" = ok ] || { echo "UNAVAILABLE: docker (reason in the snapshot section)"; return 1; }; }

sec_meta() {
  section "snapshot"
  echo "label:        $LABEL"
  echo "utc:          $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "environment:  $ENV_KIND ($(uname -sr))"
  echo "project:      $PROJECT"
  echo "docker:       $DOCKER_STATE"
}

sec_engine() {
  section "docker engine (selected fields only)"
  docker_or_skip || return 0
  dk info --format 'server={{.ServerVersion}} os={{.OperatingSystem}} kernel={{.KernelVersion}} cpus={{.NCPU}} mem_total_bytes={{.MemTotal}} cgroup=v{{.CgroupVersion}}/{{.CgroupDriver}}' 2>&1
  echo "compose: $(dk compose version --short 2>&1)"
}

sec_compose() {
  section "compose projects"
  docker_or_skip || return 0
  dk compose ls --all 2>&1
  section "containers of project $PROJECT (all states)"
  dk ps -a --filter "label=com.docker.compose.project=$PROJECT" \
    --format 'table {{.Names}}\t{{.State}}\t{{.Status}}\t{{.Image}}' 2>&1
}

sec_stats() {
  section "docker stats --no-stream (all running containers, MiB)"
  echo "note: MemUsage = cgroup usage minus inactive page cache; it is neither RSS nor the VM total."
  docker_or_skip || return 0
  local raw
  if ! raw=$(dk stats --no-stream --format '{{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}\t{{.PIDs}}' 2>&1); then
    echo "UNAVAILABLE: docker stats failed: $(printf '%s' "$raw" | head -1)"; return 0
  fi
  if [ -z "$raw" ]; then echo "(no running containers)"; S_RUNNING=0 S_SUM=0; return 0; fi
  local table
  table=$(awk -F'\t' "$AWK_MIB"'
    { split($2, mu, " / "); used = to_mib(mu[1]); lim = to_mib(mu[2])
      if (used != "NA") sum += used; n++
      printf "%-40s %10s %10s %8s %8s %6s\n", $1,
        (used == "NA" ? "NA" : sprintf("%.1f", used)), (lim == "NA" ? "NA" : sprintf("%.0f", lim)), $3, $4, $5 }
    END { printf "TOTAL\t%d\t%.1f\n", n, sum }' <<<"$raw")
  printf '%-40s %10s %10s %8s %8s %6s\n' NAME MEM_MiB LIMIT_MiB MEM% CPU% PIDS
  grep -v '^TOTAL' <<<"$table" | sort -k2 -rn
  read -r _ S_RUNNING S_SUM < <(grep '^TOTAL' <<<"$table" | tr '\t' ' ')
  printf 'sum over %s running containers: %s MiB\n' "$S_RUNNING" "$S_SUM"
}

sec_inspect() {
  section "limits and lifecycle (project $PROJECT; MiB, 0 = no limit)"
  docker_or_skip || return 0
  local ids
  ids=$(dk ps -aq --filter "label=com.docker.compose.project=$PROJECT" 2>/dev/null)
  [ -n "$ids" ] || { echo "(no containers for project $PROJECT)"; return 0; }
  # Explicit fields only: never .Config.Env or .Config.Cmd (they can carry secrets).
  # shellcheck disable=SC2086
  dk inspect --format '{{.Name}} mem_limit={{.HostConfig.Memory}} reservation={{.HostConfig.MemoryReservation}} memswap={{.HostConfig.MemorySwap}} restart={{.HostConfig.RestartPolicy.Name}} oom_killed={{.State.OOMKilled}} restarts={{.RestartCount}} health={{with index .State "Health"}}{{index . "Status"}}{{else}}-{{end}} started={{.State.StartedAt}}' $ids 2>&1 |
    awk '{ for (i = 2; i <= 4; i++) { split($i, kv, "="); if (kv[2] > 0) $i = kv[1] "=" int(kv[2] / 1048576) } print }' |
    sed 's#^/##' | sort
}

sec_cgroup() {
  section "per-container cgroup memory (MiB): anon = process memory, file = page cache charged"
  docker_or_skip || return 0
  if [ "$ENV_KIND" != linux ] && [ "$ENV_KIND" != wsl2 ]; then
    echo "UNAVAILABLE: no Linux cgroup filesystem in environment $ENV_KIND"; return 0
  fi
  local lines id name d found=0
  lines=$(dk ps --no-trunc --format '{{.ID}} {{.Names}}' 2>/dev/null)
  [ -n "$lines" ] || { echo "(no running containers)"; return 0; }
  printf '%-40s %8s %8s %8s %8s %8s\n' NAME USAGE ANON FILE SHMEM LIMIT
  while read -r id name; do
    d=""
    for c in /sys/fs/cgroup/system.slice/docker-"$id".scope /sys/fs/cgroup/docker/"$id" \
             /sys/fs/cgroup/memory/docker/"$id" /sys/fs/cgroup/memory/system.slice/docker-"$id".scope; do
      [ -r "$c/memory.stat" ] && { d=$c; break; }
    done
    [ -n "$d" ] || continue
    found=1
    if [ -r "$d/memory.current" ]; then   # cgroup v2
      awk -v name="$name" -v usage="$(cat "$d/memory.current")" -v limit="$(cat "$d/memory.max")" '
        $1 == "anon" {a = $2} $1 == "file" {f = $2} $1 == "shmem" {s = $2}
        END { printf "%-40s %8d %8d %8d %8d %8s\n", name, usage/1048576, a/1048576, f/1048576, s/1048576,
              (limit == "max" ? "none" : int(limit/1048576)) }' "$d/memory.stat"
    else                                  # cgroup v1 (total_cache includes shmem)
      awk -v name="$name" -v usage="$(cat "$d/memory.usage_in_bytes")" -v limit="$(cat "$d/memory.limit_in_bytes")" '
        $1 == "total_rss" {a = $2} $1 == "total_cache" {f = $2} $1 == "total_shmem" {s = $2}
        END { printf "%-40s %8d %8d %8d %8d %8s\n", name, usage/1048576, a/1048576, f/1048576, s/1048576,
              (limit > 2^50 ? "none" : int(limit/1048576)) }' "$d/memory.stat"
    fi
  done <<<"$lines"
  [ "$found" -eq 1 ] || echo "UNAVAILABLE: container cgroups are not visible from this namespace (with Docker Desktop they live in its own distro); use the docker stats section"
}

sec_vm() {
  section "Linux VM memory (/proc/meminfo, MiB)"
  if [ "$ENV_KIND" != linux ] && [ "$ENV_KIND" != wsl2 ]; then
    echo "UNAVAILABLE: /proc/meminfo here does not describe the Docker VM ($ENV_KIND); run inside a WSL distro or see scripts/mem-snapshot.ps1"
    return 0
  fi
  [ -r /proc/meminfo ] || { echo "UNAVAILABLE: /proc/meminfo not readable"; return 0; }
  [ "$ENV_KIND" = wsl2 ] && echo "scope: whole WSL2 VM (shared kernel) — compare with vmmemWSL, not with container sums"
  local vals
  vals=$(awk '
    { v[$1] = int($2 / 1024) }
    END {
      used = v["MemTotal:"] - v["MemAvailable:"]
      cache = v["Cached:"] + v["Buffers:"]
      swap = v["SwapTotal:"] - v["SwapFree:"]
      printf "total=%d available=%d used=%d free=%d\n", v["MemTotal:"], v["MemAvailable:"], used, v["MemFree:"]
      printf "anon=%d page_cache=%d (active_file=%d inactive_file=%d shmem=%d)\n", v["AnonPages:"], cache, v["Active(file):"], v["Inactive(file):"], v["Shmem:"]
      printf "slab=%d (reclaimable=%d) page_tables=%d swap_used=%d of %d\n", v["Slab:"], v["SReclaimable:"], v["PageTables:"], swap, v["SwapTotal:"]
      printf "SUMMARY %d %d %d %d %d\n", v["MemTotal:"], used, v["AnonPages:"], cache, swap
    }' /proc/meminfo)
  grep -v '^SUMMARY' <<<"$vals"
  echo "used = total - available (not reclaimable); page_cache is reclaimable and is what lingers after 'make down'"
  read -r _ V_TOTAL V_USED V_ANON V_CACHE V_SWAP < <(grep '^SUMMARY' <<<"$vals")
}

sec_procs() {
  section "top 15 processes by RSS visible here (MiB; names only)"
  if [ "$ENV_KIND" != linux ] && [ "$ENV_KIND" != wsl2 ]; then
    echo "UNAVAILABLE: no Linux /proc in environment $ENV_KIND"; return 0
  fi
  [ "$ENV_KIND" = wsl2 ] && echo "note: only this distro's processes; container processes run in Docker Desktop's distro"
  awk 'FNR == 1 {n = ""} $1 == "Name:" {n = $2} $1 == "VmRSS:" {printf "%8.1f %s\n", $2 / 1024, n}' \
    /proc/[0-9]*/status 2>/dev/null | sort -rn | head -15
}

sec_disk() {
  section "docker disk usage (disk, not RAM)"
  docker_or_skip || return 0
  dk system df 2>&1
  echo "dangling volumes: $(dk volume ls -q -f dangling=true 2>/dev/null | wc -l | tr -d ' ')"
}

{
  sec_meta
  sec_engine
  sec_compose
  sec_stats
  sec_inspect
  sec_cgroup
  sec_vm
  sec_procs
  sec_disk
} > "$FILE" 2>&1 || { echo "error: cannot write $FILE" >&2; exit 1; }

SUMMARY="$OUT_DIR/summary.tsv"
if [ ! -e "$SUMMARY" ]; then
  printf 'utc\tlabel\tenv\tproject\tdocker\trunning\tcontainers_mib\tvm_total_mib\tvm_used_mib\tvm_anon_mib\tvm_cache_mib\tvm_swap_used_mib\tfile\n' > "$SUMMARY"
fi
docker_short=ok
[ "$DOCKER_STATE" = ok ] || docker_short=unavailable
printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
  "$TS" "$LABEL" "$ENV_KIND" "$PROJECT" "$docker_short" "$S_RUNNING" "$S_SUM" \
  "$V_TOTAL" "$V_USED" "$V_ANON" "$V_CACHE" "$V_SWAP" "$(basename "$FILE")" >> "$SUMMARY"

echo "$FILE"
