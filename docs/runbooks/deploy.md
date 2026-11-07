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
`IMAGE_TAG` empty: `deploy.sh` sets them. Open ports 22, 80/tcp and 443/tcp+udp (caddy, ADR-039),
and for chat calls (ADR-034) 3478/udp, 3478/tcp and 49160-49200/udp (coturn); the
TURN host record (`TURN_PUBLIC_HOST`) must be DNS-only, Cloudflare does not proxy UDP. Everything
else listens on 127.0.0.1. Point the DNS records of `LANDING_DOMAIN`, `PUBLIC_WEB_HOST` and the
`MINIO_PUBLIC_ENDPOINT` host at the server **before** the first deploy: caddy requests their
certificates on start.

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

Repository variables (Settings → Secrets and variables → Actions → Variables), public values
baked into the images:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_PRIVY_APP_ID` | Privy app id |
| `NEXT_PUBLIC_APP_URL` | workspace origin, e.g. `https://provaspace.app` (ADR-039; empty = one domain) |
| `NEXT_PUBLIC_LANDING_URL` | landing origin, e.g. `https://provaspace.me`: Home and sign-out on the workspace go back there |
| `IMAGE_PLATFORMS` | the servers' CPU: `linux/arm64` (Oracle A1), default `linux/amd64` |
| `STAGING_DEPLOY_ENABLED` | `true` once the `staging` Environment above is filled |

Then delete the local private key copy you no longer need.

## The Oracle A1 host (provaspace, ADR-039)

One Oracle Cloud A1 Flex VM (ARM64, 2 OCPU, 12 GB, 100 GB, Ubuntu 24.04 aarch64) is the
`staging` Environment: every push to main deploys it. Before the setup above:

1. **DNS** (at the registrar, or Cloudflare with the proxy OFF, i.e. DNS only):
   `A provaspace.me`, `A provaspace.app` and `A files.provaspace.app` → the VM's public IPv4.
   `.app` and `.me` are HTTPS-only in browsers (HSTS preload); caddy handles it.
2. **Oracle firewall**: Networking → VCN → Security List of the VM's subnet (or its NSG) →
   Ingress rules from `0.0.0.0/0`: TCP 22, 80, 443; UDP 443; TCP+UDP 3478; UDP 49160-49200.
   Docker's own iptables chains come before the image's `REJECT` rules, so published ports
   need no `iptables` change. If one still times out, check
   `sudo iptables -L FORWARD -n --line-numbers` (the DOCKER chains must be listed first).
3. **`.env`** (besides the secrets):

   ```bash
   PUBLIC_WEB_URL=https://provaspace.app
   PUBLIC_WEB_HOST=provaspace.app
   PUBLIC_API_URL=https://provaspace.app
   MINIO_PUBLIC_ENDPOINT=https://files.provaspace.app
   LANDING_DOMAIN=provaspace.me
   ACME_EMAIL=<your e-mail>
   TURN_PUBLIC_HOST=<public IPv4>          # an IP needs no DNS record
   TURN_EXTERNAL_IP=<public IPv4>
   OAUTH_REDIRECT_URL=https://provaspace.app/api/v1/auth/oauth/google/callback
   GITHUB_REDIRECT_URL=https://provaspace.app/api/v1/auth/oauth/github/callback
   ```

4. **Outside consoles**: Privy dashboard → allowed origins `https://provaspace.app`. Google
   and GitHub OAuth apps → the two redirect URLs above.
5. **GitHub**: the `staging` Environment's secrets, and repository variables
   `IMAGE_PLATFORMS=linux/arm64`, `NEXT_PUBLIC_APP_URL=https://provaspace.app`,
   `NEXT_PUBLIC_LANDING_URL=https://provaspace.me`,
   `STAGING_DEPLOY_ENABLED=true` (tables above). Then push to main, or Actions →
   CD - Staging → Run workflow (branch `main`). Variables are read when a run starts, so
   after changing one, start a new run rather than re-running an old one.

Check after the first deploy: `https://provaspace.me` shows the landing page and its
"Bắt đầu"/sign-in buttons open `https://provaspace.app`; an upload in the workspace goes to
`https://files.provaspace.app`; `docker compose -p freelance-staging logs caddy` shows
`certificate obtained successfully` for all three hosts.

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
