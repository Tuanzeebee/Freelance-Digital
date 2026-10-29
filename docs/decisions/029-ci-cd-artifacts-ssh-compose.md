# ADR-029: CI/CD — versioned ai-service artifacts, compose deploys over SSH

Status: Proposed (2026-10-27; plan approved by the owner, awaiting review). Builds on ADR-028 (production compose overlay).
Replaces the k3s + Helm plan for staging/production: the Helm jobs never ran (`if:
false`, no cluster, chart path `deploy/helm` did not exist).

## Context

- Release images could not be built off a personal machine: ai-service's similarity
  index, pricing models and vi→en model were gitignored files in one working copy.
- CI built only changed images and never escrow, dispute or job, so no commit had a
  complete `:<sha>` set; promotion pulled per image and failed on the first gap.
- `cd-production.yml` also ran on every published GitHub release — including the
  ai-service artifact release (27/10: failed at `docker pull`, nothing tagged).
- Each environment is one 8 GB VPS running `docker-compose.prod.yml` (ADR-028).

## Decision

**Artifacts.** `scripts/ai-artifacts.sh` packs the index, pricing models and the
Hugging Face model (files pinned by revision and sha256) into a deterministic tar,
published as a GitHub release `ai-artifacts-v<N>`. `services/ai-service/artifacts.lock`
names the release and holds the bundle's and every file's sha256. The image is built
only from the build context `ai-artifacts` (`fetch` = download + verify), and the
Dockerfile re-checks it against the lock of the same commit; the working copy's
copies are excluded. A new version = `pack` + `publish` + commit the new lock.

**CI** (`ci.yml`). ai-service tests run with the image's package set
(`constraints.txt`) and the locked artifacts; compose configs (dev, release images,
production with every variable of `.env.production.example`) are checked on every PR.

**Images** (`cd-staging.yml`, every push to main). All 10 images are baked from
`docker-compose.yml` + `docker-compose.images.yml` — the definitions `make
images-push` uses — and pushed as `ghcr.io/<owner>/fdasmart-<component>:<sha>`.

**Deploy** (`deploy.yml`, called by both CD workflows). Over SSH with a pinned host
key, the job uploads the commit's release files (compose files, mounted configs,
migrations, scripts; ~14 KB) to `/opt/fdasmart/<env>/releases/<sha>` and runs
`scripts/deploy.sh <env> <sha>` there:

1. `pull` every image of that sha — on failure nothing has changed, exit 1;
2. `up -d --no-build --remove-orphans` (project `freelance-<env>`, settings and
   secrets from `/opt/fdasmart/<env>/.env`, never in git or CI);
3. `scripts/health-check.sh` on all 10 services;
4. good: write the sha to `current`, keep 5 releases and only their images;
   bad: run steps 2–3 for the previous `current` and exit 1.

The server pulls with the job's own `GITHUB_TOKEN` (stdin → `docker login`, logout on
exit): no registry credential stays on the server.

**Staging** deploys every push to main after its images. **Production** is
`workflow_dispatch` with a full SHA: the `production` Environment's required reviewers
approve, the same deploy runs, and only after it succeeds are that sha's images tagged
`:production` (registry-side `imagetools`), so the tag always names what runs.
Rollback = run CD - Production again with the earlier SHA.

## Consequences

- Migrations run forward only; a rollback restores images and compose files, not the
  schema. Every migration must be expand/contract: the previous release must still
  work on the new schema (add columns/tables; drop or rename one release later).
- Not zero-downtime: changed containers are recreated (seconds; ai-service longer).
- Staging and production need separate hosts: same public ports, and two full stacks
  do not fit in 8 GB.
- Every push to main runs 10 image builds (layer cache keeps unchanged ones short),
  billed Actions minutes in a private repo.
- If the SSH connection drops mid-deploy the script stops where it was; rerun the
  workflow (same sha) — every step is idempotent.
- Helm charts under `infrastructure/helm` stay, unused.

## Verified (27/10, on the dev machine)

- Artifacts: two packs give the same bundle sha; image built from the fetched release,
  offline and without the HF cache, returns byte-identical AI results; tampered,
  extra, missing, empty and absent artifact contexts all fail the build; publish, then
  a clean fetch, matches the lock; the release asset digest equals the lock.
- CI simulation: clean `git archive` + locked artifacts → 235 passed, 0 failed.
- Deploy: `scripts/deploy.sh` against a local registry with the production overlay
  and the files `deploy.yml` uploads. Good release: pulled, migrated (6 services),
  10/10 healthy in 34 s, `current` written. Release with a broken job-service: health
  check failed, rolled back, all 13 containers on the previous images and 10/10
  healthy, exit 1 (4.5 min, mostly the health-check retries). Release whose images
  were never pushed: `pull failed, nothing changed`, exit 1, stack untouched. This test
  caught `'services/*/migrations'` matching no file in `git archive` (fixed: `/*`).
  Not run: the GitHub workflows themselves and the SSH hop (branch not pushed, no
  server yet).
