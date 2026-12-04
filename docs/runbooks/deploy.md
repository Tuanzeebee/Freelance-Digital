# Runbook: deploys (staging, production)

How it works: ADR-031. Workflows: `.github/workflows/cd-staging.yml` (push to main →
images → staging), `cd-production.yml` (manual), `deploy.yml` (shared). Server side:
`scripts/deploy.sh`.

**Staging deploy is off** until the setup below is done: the deploy job runs only when
repository variable `STAGING_DEPLOY_ENABLED` is `true` (images are still published on every push; only changed ones are built, ADR-031 addendum).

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
else listens on 127.0.0.1. Point the DNS records of `PUBLIC_WEB_HOST` and the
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
| `NEXT_PUBLIC_APP_URL` | site origin, `https://provaspace.app`, or unset (ADR-039: one domain) |
| `IMAGE_PLATFORMS` | the servers' CPU: `linux/arm64` (Oracle A1), default `linux/amd64` |
| `STAGING_DEPLOY_ENABLED` | `true` once the `staging` Environment above is filled |

Then delete the local private key copy you no longer need.

## The Oracle A1 host (provaspace, ADR-039)

One Oracle Cloud A1 Flex VM (ARM64, 2 OCPU, 12 GB, 100 GB, Ubuntu 24.04 aarch64) is the
`staging` Environment: every push to main deploys it. Before the setup above:

1. **DNS** (at the registrar, or Cloudflare with the proxy OFF, i.e. DNS only):
   `A provaspace.app` and `A files.provaspace.app` → the VM's public IPv4.
   `.app` is HTTPS-only in browsers (HSTS preload); caddy handles it.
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
   ACME_EMAIL=<your e-mail>
   TURN_PUBLIC_HOST=<public IPv4>          # an IP needs no DNS record
   TURN_EXTERNAL_IP=<public IPv4>
   OAUTH_REDIRECT_URL=https://provaspace.app/api/v1/auth/oauth/google/callback
   GITHUB_REDIRECT_URL=https://provaspace.app/api/v1/auth/oauth/github/callback
   ```

4. **Outside consoles**: Privy dashboard → allowed origins `https://provaspace.app`. Google
   and GitHub OAuth apps → the two redirect URLs above.
5. **GitHub**: the `staging` Environment's secrets, and repository variables
   `IMAGE_PLATFORMS=linux/arm64`, `NEXT_PUBLIC_APP_URL=https://provaspace.app` (or unset:
   one domain, ADR-039 addendum),
   `STAGING_DEPLOY_ENABLED=true` (tables above). Then push to main, or Actions →
   CD - Staging → Run workflow (branch `main`). Variables are read when a run starts, so
   after changing one, start a new run rather than re-running an old one.

Check after the first deploy: `https://provaspace.app` shows the landing page, Home and the
header stay on `provaspace.app`, sign-in opens the workspace there; an upload in the workspace
goes to `https://files.provaspace.app`; `docker compose -p freelance-staging logs caddy` shows
`certificate obtained successfully` for both hosts.

## Capacity on the one host (ADR-057)

Each step needs the owner's go-ahead; none is run by a deploy.

**Swap** (once). The `mem_limit`s add up to ~20 GiB on 12 GB: when several containers peak
together, swap makes the host slow down instead of the OOM killer picking a process.

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system
free -h    # Swap: 4.0Gi
```

**pg_stat_statements** (once, after the first deploy with ADR-057: Postgres must restart to
preload it). Then the slowest and most-called queries are one SELECT away:

```bash
docker compose -p freelance-<env> exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c 'CREATE EXTENSION IF NOT EXISTS pg_stat_statements;'
# before a load test:  SELECT pg_stat_statements_reset();
# after it:            SELECT calls, round(mean_exec_time::numeric,2) AS ms, left(query,120)
#                      FROM pg_stat_statements ORDER BY calls DESC LIMIT 20;
```

A statement whose `calls` is about (list requests × rows per page) is an N+1; one with
`mean_exec_time` above ~20 ms needs `EXPLAIN ANALYZE` and probably an index.

**Connections.** Each Go process opens at most 10 (`db.New`); `pool_max_conns=N` in its
`DATABASE_URL` overrides that. Keep the sum under Postgres `max_connections` (120) minus ~20.
Live count: `SELECT count(*), application_name FROM pg_stat_activity GROUP BY 2;`

**Load test** (k6, on the VM, inside the compose network; it loads staging hard, so pick a
quiet hour). From outside, every request comes from one IP and the per-IP read limit (120/min)
answers 429; inside the network the gateway trusts `X-Forwarded-For` (`TRUSTED_PROXIES`), and
the script gives each VU its own address, so each VU counts as one visitor:

```bash
# from the repo: releases/<sha> holds only compose files, configs and migrations
scp services/asset-service/scripts/k6/marketplace_read.js oracle:/tmp/
# on the VM
docker run --rm -i --network freelance-staging_default grafana/k6:2.1.0 run \
  -e BASE_URL=http://api-gateway:8080 -e MAX_VUS=500 - < /tmp/marketplace_read.js
# optional: -e TOKEN=<access token of one account> adds a light sample of AI matches
```

The summary lists 429s apart from 5xx. While it runs: `bash scripts/mem-snapshot.sh` and
`docker stats --no-stream`. Local numbers and the dev-compose override this needs:
`docs/perf/2026-11-20-baseline.md`.

**More CPU and RAM for free.** Oracle Always Free covers A1 up to 4 OCPU and 24 GB in total
per tenancy; this VM uses 2 OCPU / 12 GB. In the Console: Governance → Limits, Quotas and
Usage → filter "A1" to see what is left; if nothing else uses it, Compute → Instances → the
VM → Edit → Shape → 4 OCPU / 24 GB (the VM reboots: pick a quiet hour). Then raise the caps
that ADR-057 sized for 2 OCPU (`cpus:` of ai-service/clamav) if the load test asks for it.

**Cloudflare proxy: not yet.** DNS stays "DNS only". Turning the orange cloud on would
(1) make every client look like a Cloudflare IP to caddy and the gateway, so the per-IP rate
limits would share a few buckets until caddy trusts Cloudflare's ranges (`trusted_proxies`);
(2) cap request bodies at 100 MB on the free plan, which breaks large presigned uploads to
`files.provaspace.app`; (3) change how caddy obtains certificates. Static files already carry
long `Cache-Control` headers from Next, so the gain is small for now.

## Normal flow

1. Merge to `main` → CD - Staging publishes the 12 images `:<sha>` (building the changed ones) and deploys staging.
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

## Push to GHCR fails: `denied: permission_denied: read_package`

The package was first pushed by hand, so this repository's workflows have no access to it
(billing-service and mcp-server, 2026-12-01). Linking it to the repository is not enough.
Package → Package settings → Manage Actions access → Add Repository → `Freelance-Digital`,
role **Write** (there is no API for it), then re-run the failed jobs. Let CI do the first push
of a new service and it never happens.

## PE-1 flags: evidence receipts and previews (ADR-064)

Three flags in the environment's `.env`, all `false` in `.env.production.example`. A deploy
with them off behaves like before PE-1 except Part A's honest report (no flag); `pdf-renderer`
still starts (profile `full`) and idles at about 15 MB.

| Flag | Turns on | Needs |
|---|---|---|
| `EVIDENCE_ENABLED` | signed L1/L2 receipts after sealing, backfill 20 assets per sweep, anchoring of receipt batches, `/verify` verdicts | `EVIDENCE_SIGNING_KEY` (asset-worker only) and `EVIDENCE_PUBLIC_KEYS` (both), from `bash scripts/gen-receipt-key.sh --evidence --print`; production keeps the private key in Vault |
| `PREVIEW_ENABLED` | watermarked image and n8n workflow previews: seller review, publish by hash, 15-minute viewing keys | ai-service up (NSFW moderation fails closed); `EVIDENCE_ENABLED` for the `P1_RENDER` receipt |
| `PREVIEW_PDF_ENABLED` | PDF previews rendered in `pdf-renderer` | `PREVIEW_ENABLED=true` |
| `PREVIEW_SITE_ENABLED` (PE-2, ADR-065) | interactive static-site previews: packaging, signed-in 15-minute sessions on `<label>.PREVIEW_SITE_DOMAIN` served by `preview-gateway` | `PREVIEW_ENABLED=true`; `PREVIEW_SITE_KEY` (hex, at least 32 bytes, asset-service + preview-gateway only), `PREVIEW_GATEWAY_MINIO_PASSWORD` (minio-init makes the read-only user), `PREVIEW_SITE_DOMAIN`, `PREVIEW_SITE_URL`, `PREVIEW_PARENT_ORIGIN`; the wildcard domain, its certificate and Caddy (Part C, each step asked) |
| `PREVIEW_OFFICE_ENABLED` (PE-2, ADR-065) | Office previews (PPTX DOCX XLSX ODP ODT PPT DOC): `office-renderer` converts to PDF, then the PDF path | `PREVIEW_PDF_ENABLED=true`; the `office-renderer` image (`fdasmart-office-renderer`, about 775 MB) pulled |

**Order** (spec §13), each step on local first, then staging, each with the owner's go-ahead:
`EVIDENCE_ENABLED` → `PREVIEW_ENABLED` → `PREVIEW_PDF_ENABLED` → `PREVIEW_OFFICE_ENABLED` → `PREVIEW_SITE_ENABLED`. Change the flag in `.env`, then
recreate asset-service and asset-worker (`docker compose -p freelance-<env> … up -d asset-service asset-worker`)
and restart api-gateway (its proxy keeps the old container address for a while).

**Anchoring.** Receipt batches go to blockchain-service like escrow, dispute and job-service
batches and are anchored with its existing key on the chain it is configured for. On staging that
is Fuji: the first evidence anchor is a Fuji transaction and needs the owner's approval (D-16).

**Checks after each step:**

```bash
# a sealed asset gets receipts and a report that verifies
curl -s https://<host>/api/v1/assets/<id>/verification | jq '.data.evidence_status'   # available
node scripts/verify_asset.mjs <id> --api https://<host> --rpc <rpc>                  # exit 0 = VERIFIED
# pdf-renderer is still isolated on this host (project freelance-<env>, scripts/deploy.sh)
bash scripts/test-pdf-renderer-isolation.sh freelance-<env>
bash scripts/test-office-renderer-isolation.sh freelance-<env>                         # PE-2
bash scripts/test-preview-gateway-isolation.sh freelance-<env>                          # PE-2 sites
# nothing failing for want of the renderer
docker compose logs --since 1h asset-worker | grep -c RENDERER_OFF                    # 0
```

Dashboard `monitoring/grafana/dashboards/asset-preview.json`; playbooks in
`services/asset-service/RUNBOOK.md` §3.

**Rollback**, fastest first (master plan, "Rollback"):

| What | How | Data |
|---|---|---|
| Site previews | `PREVIEW_SITE_ENABLED=false` on asset-service, asset-worker and preview-gateway, recreate the three: published sites disappear, open sessions stop at their next request | kept; the 0022 down migration refuses while site rows exist |
| Office previews | `PREVIEW_OFFICE_ENABLED=false`, recreate both processes: published Office previews disappear at once, old keys 403, PDF/images/workflow untouched | kept; the 0021 down migration refuses while office rows exist |
| PDF previews | `PREVIEW_PDF_ENABLED=false`, recreate both processes: published PDF previews disappear at once, old keys 403, images and workflow untouched (Office previews too: they need it) | kept |
| All previews | `PREVIEW_ENABLED=false`; one preview: admin asset panel → disable (reason recorded) | kept, private |
| Receipts | `EVIDENCE_ENABLED=false`: the report falls back to Part A | rows kept; the down migrations refuse while rows exist |
| Code | previous image tag (above); it runs on the new schema (migrations 0018–0020 are additive) | none |

Resources (office-renderer, A0 on x86-64 with 1 CPU): a 20-slide deck 0.5 s / 60 MiB, a 30-page
DOCX under 1 s / 105 MiB, capped at 1 GiB and 0.5 CPU. On the A1 at those caps (gate G-A, 04/12/2026):
20-slide deck 2.0 s / 56 MiB, 30-page DOCX 2.6 s / 101 MiB, 1M-cell sheet 7.4 s / 78 MiB, 1,000-slide
deck 19.5 s / 839 MiB; api-gateway /health P99 stays under 4 ms while it converts. Resources (pdf-renderer): idle renderer about 15 MB; one PDF up to 768 MB (capped) for 2–5 s on x86-64,
about 4 s for 5 pages on the A1 (G0, spec §9.6). One document at a time.

## PE-2 site previews: domain, certificate, enable (ADR-065)

Sessions run at `<label>.provaspace.me`, a registrable domain that is not the app's own, so a
seller's script never shares an origin or a cookie jar with Prova. Only **one** environment can own
the wildcard record (today: staging on the Oracle A1). The app domain stays DNS-only (ADR-057);
`provaspace.me` is proxied by Cloudflare because only the proxy's free Universal SSL covers the
first-level wildcard (`*.provaspace.me`, not deeper; checked against Cloudflare's docs 04/12/2026).

**1. Cloudflare (owner, dashboard of the `provaspace.me` zone):**

1. DNS → Records → Add record: type `A`, name `*`, IPv4 = the VM's public IPv4, proxy status
   **Proxied** (orange cloud). No other record is needed.
2. SSL/TLS → Overview → encryption mode **Full (strict)**.
3. SSL/TLS → Edge Certificates: Universal SSL is *Active* for `provaspace.me, *.provaspace.me`;
   Always Use HTTPS on; Minimum TLS 1.2.
4. Turn off everything that rewrites responses (it would change the seller's files and break the
   gateway's CSP): Scrape Shield → Email Address Obfuscation off; Speed → Optimization →
   Rocket Loader off. Leave Bot Fight Mode off for this zone (its JS challenge cannot run in the
   sandboxed frame).
5. SSL/TLS → Origin Server → Create Certificate: "Generate private key and CSR with Cloudflare",
   key type ECC, hostnames `*.provaspace.me` and `provaspace.me`, validity 15 years. Save the
   **Origin Certificate** as `origin.pem` and the **Private Key** (shown once) as `origin.key` on
   your machine, never in the repo or a chat, and tell Claude the folder: Claude copies both to the
   server over SSH. Renew before it expires: the zone stays on Full (strict) and shows 526 after.

**2. Server (Claude over SSH, D-25), project `freelance-<env>`, root `/opt/fdasmart/<env>`:**

```bash
cd /opt/fdasmart/<env>
install -d -m 700 preview-tls                          # origin.pem 0644, origin.key 0600 copied in here
echo 'import /etc/caddy/preview-site.caddy' > preview-tls/site.caddy
# secrets made on the server, never printed
{ echo "PREVIEW_SITE_KEY=$(openssl rand -hex 32)"; echo "PREVIEW_GATEWAY_MINIO_PASSWORD=$(openssl rand -hex 24)"; } >> .env
cat >> .env <<'ENV'
PREVIEW_SITE_DOMAIN=provaspace.me
PREVIEW_SITE_URL=https://*.provaspace.me/
PREVIEW_PARENT_ORIGIN=https://provaspace.app
PREVIEW_TLS_DIR=/opt/fdasmart/<env>/preview-tls
ENV
```

Then redeploy the current release (`scripts/deploy.sh <env> $(cat current)`): minio-init makes the
read-only `preview-gateway` user, Caddy loads the `*.provaspace.me` block. With the flag still off:

```bash
docker compose -p freelance-<env> logs caddy | grep -i error                 # nothing about preview-tls
curl -s -o /dev/null -w '%{http_code}\n' https://checkcheckcheck.provaspace.me/   # 404 from preview-gateway
bash scripts/test-preview-gateway-isolation.sh freelance-<env>                  # ISOLATED
```

**3. Enable:** `PREVIEW_SITE_ENABLED=true` in `.env`, recreate asset-service, asset-worker and
preview-gateway, restart api-gateway; smoke test from a real browser: a published site opens in
the Live preview tab, the session host is `<label>.provaspace.me`, DevTools shows the gateway's CSP
and no request leaves for another origin except fonts/images over https.

**Rollback:** `PREVIEW_SITE_ENABLED=false` (sessions stop at their next request); to drop the
domain too, delete `preview-tls/site.caddy` and redeploy (Caddy serves no preview block).

**Public Suffix List** (owner, C3): until `provaspace.me` is on the list, a cookie one session sets
for `provaspace.me` is visible to other sessions (the gateway never reads cookies; ADR-065 honest
limits). Draft of the request: `docs/runbooks/psl-provaspace-me.md`.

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
