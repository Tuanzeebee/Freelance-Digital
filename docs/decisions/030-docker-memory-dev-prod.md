# ADR-030: Docker memory — dev on WSL2, production on one 8 GB VPS

Measured 2026-10-27 on the dev machine (Windows 11, 16 GB, WSL 2.7.3 capped at
6 GB, Docker Desktop engine 29.8). Same timeline each run: Docker idle → start →
3 min warm-up → requests (gateway, web, AI match EN/VI, similarity) → 10 min idle
→ `compose stop` → 12 min. Per-container numbers are cgroup v2 (`memory.current`,
`anon`, `memory.peak`) read inside the docker-desktop VM; VM numbers are its
`/proc/meminfo`; vmmemWSL is the Windows working set.

## What uses the memory

- Warm full stack: containers 4.07 GB (2.74 GB anon), VM used 3.7–3.8 GB.
  vmmemWSL sits at the 6 GB cap anyway: the rest is page cache. `make up-full`'s
  `--build` alone took the cache from 1.1 to 4.7 GB and left Windows ~0.5 GB free.
- ai-service 1.74 GB: similarity index 537 MB (loaded at startup by the detection
  consumer), vi→en translator 421 MB + torch 179 MB (`TRANSLATOR_WARMUP`), pricing
  import 148 MB (pandas/sklearn/xgboost). ClamAV ~0.96 GB (about twice that during
  a signature reload). Grafana 0.5 GB (peak 0.9). The ten Go processes ~160 MB in all.
- RAM "left after stop" is not a leak. vmmemWSL drops from 6.0 to ~3.4 GB within
  30 s (VM page cache + slab + engine), then Docker Desktop's idle mode stops the VM
  5–6 min after the last container stops and vmmemWSL reaches 0 about a minute
  later (twice: 5 min 28 s and 5 min 18 s). Any `docker` or `wsl -d docker-desktop`
  command restarts it; a running container of any project, or an open distro, keeps
  it. `autoMemoryReclaim=dropCache` (the WSL default) released nothing in that window.

## Decisions

Dev (`make up-full` unchanged):
- `make up-dev`: every profile except obs and the web container, no rebuild unless
  `BUILD=1`. Run the UI with `make web`.
- Dev compose loads the vi→en model and the pricing artifacts on first use
  (`TRANSLATOR_WARMUP`, `PRICING_WARMUP` default 0; set 1 in `.env` to warm them).
  The first Vietnamese match then takes ~10 s instead of ~0.6 s.
- `.wslconfig` stays as it is (6 GB, swap 2 GB). Not `gradual`: it hangs Docker.

Production (`docker-compose.prod.yml` + `docker-compose.images.yml`, Compose ≥ 2.24.4):
- The server never builds: `make images-push` (or CI) builds and pushes
  `<registry>/fdasmart-<component>:<tag>`; the deploy (ADR-031: `scripts/deploy.sh`) pulls and runs
  `up -d --no-build`. ai-service's artifacts come from a versioned release
  (ADR-031), so CI builds it too.
- `restart: unless-stopped` (one-shots keep "no"), logs 3×10 MB, 30 s stop grace
  for Postgres/RabbitMQ; only web 3000, gateway 8080 and MinIO 9000 public, the rest
  on 127.0.0.1; `APP_ENV=production`, no dev credential fallbacks, mailhog off.
- Limits are blast-radius caps from these measurements, not reservations (≈20 GiB
  in total on 8 GB): 256m for services without file bodies, 512m user-service/web,
  1g for services that hold a file in memory (gateway, asset, dispute, job with
  `GOMEMLIMIT=900MiB`, minio), Postgres 2g with `oom_score_adj -500`, ai-service and
  ClamAV keep 3g (ai-service holds a whole bundle, up to 500 MB, while scanning).
- Postgres `max_connections=200` (9 pools × 20; also in dev) and `shared_buffers=512MB`.
  Superseded by ADR-057: 10 pools × 10 (`db.New` default, `pool_max_conns` overrides), prod 120.
- Redis `maxmemory 256mb`, `noeviction`, AOF on a volume: it holds the JWT denylist,
  OTP/reset tokens, SIWE nonces, download grants and rate limits, all with TTLs, so
  no eviction policy is safe.
- RabbitMQ `vm_memory_high_watermark.absolute = 600MiB` (also dev): the default was
  computed from host RAM (2.48 GB) above its 1 GB limit.
- Meilisearch `MEILI_MAX_INDEXING_MEMORY=512Mb` below its 1g limit.

Also fixed on the way: user-service migrations run first (a fresh database stopped
at notification-service's chat tables), the gateway drains on SIGTERM instead of
exiting 2, `make health` checks web on `/` and covers dispute/job, and the
ai-service image installs with `constraints.txt` (a rebuild had moved torch).

## Results

Same script, three runs (MiB). run1 = `make up-full` on the branch base, run2 =
`make up-full` with this ADR, run3 = `make up-dev`.

| Run | Containers (warm) | VM used (warm) | VM used peak | Windows free (warm) | Windows free min |
|---|---|---|---|---|---|
| run1 up-full, before | 4070 | 3732 | 3859 | 912 | 488 |
| run2 up-full, after | 3500 | 3315 | 3764 | 1370 | 982 |
| run3 up-dev | 2822 | 2850 | 3453 | 2078 | 1193 |

After the first Vietnamese query (translator loaded): 4079 / 3921 / 3676 MiB in
containers. Swap in the VM: 119 MiB in run1, 0 in run3.

- Behaviour: gateway p50 2–3 ms / p99 20–25 ms in all runs; all 10 health checks
  pass; the gateway exits 0 on stop; the VM stopped 5 min 18 s and 5 min 14 s after
  `compose stop`. 14 fixed AI queries return
  byte-identical responses before and after the lazy loads; pricing tests 107 passed.
- E2E on the branch: `e2e_job` 134/134, `e2e_p7` 15/15.
- Production overlay booted with test secrets: 10/10 healthy, migrate exit 0, limits,
  127.0.0.1 ports, Postgres/Redis/RabbitMQ settings as above. After a Docker restart
  (a reboot), every service came back on its own within 30 s (unless-stopped plus
  dependency restarts, about 8 each), Redis data kept.

## Rollback

Every change is its own commit on `feature/docker-ram`; `git revert` one. The
overlays are additive: drop `-f docker-compose.prod.yml` / `-f
docker-compose.images.yml` to get the old deploy back (`--build` on the server).
No volume, image or build cache was deleted.

## Open

- CI: publish every image (escrow, dispute, job are missing; unchanged components
  get no `:<sha>`, so promotion fails) and give it the ai-service artifacts.
- Similarity index lazy load (537 MB in dev until the first upload), if wanted.
- With up-dev, a 5 GB WSL cap would leave enough room; that is a `.wslconfig`
  change and a `wsl --shutdown`, the owner's call.
