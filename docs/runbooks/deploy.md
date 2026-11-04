# Runbook: deploys (staging, production)

How it works: ADR-031. Workflows: `.github/workflows/cd-staging.yml` (push to main →
images → staging), `cd-production.yml` (manual), `deploy.yml` (shared). Server side:
`scripts/deploy.sh`.

**Staging deploy is off** until the setup below is done: the deploy job runs only when
repository variable `STAGING_DEPLOY_ENABLED` is `true` (images are still built on every push).

## One-time setup per environment (`staging`, `production`)

Each environment is its own VPS (8 GB / 4 vCPU; two stacks do not fit on one).

**Server** (Ubuntu, as root):

```bash
# Docker Engine + compose plugin >= 2.24.4 (docs.docker.com/engine/install/ubuntu)
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy          # docker group = root on this host: deploy-only box
install -d -o deploy -g deploy -m 750 /opt/fdasmart/production   # or staging
```

As `deploy`: copy `.env.production.example` to `/opt/fdasmart/<env>/.env`, fill
every value (see its comments; random keys e.g. `openssl rand -hex 32`), `chmod 600`. Leave `IMAGE_REGISTRY` and
`IMAGE_TAG` empty: `deploy.sh` sets them. Open ports 22, 3000 (web), 8080 (gateway),
9000 (MinIO), and for chat calls (ADR-034) 3478/udp, 3478/tcp and 49160-49200/udp (coturn); the
TURN host record (`TURN_PUBLIC_HOST`) must be DNS-only, Cloudflare does not proxy UDP. Everything
else listens on 127.0.0.1.

**SSH key** (on your machine, never on the server or in git):

```bash
ssh-keygen -t ed25519 -N "" -C "fdasmart-deploy-production" -f fdasmart-deploy-production
ssh-keyscan -t ed25519 <host> > known_hosts.production
```

Append `fdasmart-deploy-production.pub` to `/home/deploy/.ssh/authorized_keys`. Check
the scanned key against the server's own `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`.

**GitHub** → Settings → Environments → `production` (and `staging`):

| Kind | Name | Value |
|---|---|---|
| secret | `DEPLOY_HOST` | server IP or name |
| secret | `DEPLOY_USER` | `deploy` |
| secret | `DEPLOY_SSH_KEY` | contents of `fdasmart-deploy-production` (private key) |
| secret | `DEPLOY_KNOWN_HOSTS` | contents of `known_hosts.production` |
| variable | `PUBLIC_WEB_URL` | optional, shown as the deployment link |

`production` only: Required reviewers (the owner), and Deployment branches = `main`.
Repository variable `NEXT_PUBLIC_PRIVY_APP_ID` (public, baked into the web image).

Then delete the local private key copy you no longer need.

## Normal flow

1. Merge to `main` → CD - Staging builds the 10 images `:<sha>` and deploys staging.
2. Check staging. Actions → CD - Production → Run workflow → the full SHA from step 1.
3. A reviewer approves the `production` deployment → deploy → images tagged `:production`.

What is running: `cat /opt/fdasmart/<env>/current`, or the environment's deployment
history on GitHub.

## When a deploy fails

The job log ends with one of:

- `pull failed, nothing changed` — an image of that sha is missing (CD - Staging not
  green for it) or the registry was unreachable. Nothing was touched.
- `rolled back, <env> is at <prev>` — the new release did not pass the health check;
  the previous one runs again. Find the failing service above (`[FAIL] …`), then on
  the server: `docker compose -p freelance-<env> logs --tail 200 <service>`.
- `ROLLBACK FAILED` — nothing healthy is running. Follow "Manual deploy" below with
  the last good sha (`current`), or fix forward with a new commit.
- SSH/connection error — rerun the job (same sha); every step is idempotent.

## Rollback / manual deploy

Preferred: run CD - Production (or, for staging, re-run an older CD - Staging run) with
the earlier SHA — its images are still in GHCR under `:<sha>`.

From the server (when GitHub Actions is down), with a GitHub token that has
`read:packages`, for a sha whose release directory exists:

```bash
docker login ghcr.io -u <github-user>            # token on stdin
IMAGE_REGISTRY=ghcr.io/<owner> bash /opt/fdasmart/<env>/releases/<sha>/scripts/deploy.sh <env> <sha>
docker logout ghcr.io
```

Database: migrations are never rolled back by a deploy (ADR-031, expand/contract). If a
migration itself must be undone, do it by hand with `migrate … down 1` for that service's
table (`<service>_schema_migrations`) after taking a backup.

## Reboot, crash

Long-running services have `restart: unless-stopped`: after a Docker or host restart
everything comes back on its own (measured: healthy within ~30 s, a few dependency
restarts each). One-shots (`migrate`, `minio-init`) do not rerun; they are not needed
until the next deploy.

## Disk

`deploy.sh` keeps the 5 newest releases and removes images of older ones. Other images
(base images, old pulls) are left alone; check with `docker system df`.
