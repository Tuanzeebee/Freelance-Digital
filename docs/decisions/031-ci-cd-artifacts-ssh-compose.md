# ADR-031: CI/CD — versioned ai-service artifacts, compose deploys over SSH

Status: Proposed (2026-10-27; plan approved by the owner, awaiting review). Builds on ADR-030 (production compose overlay).
Replaces the k3s + Helm plan for staging/production: the Helm jobs never ran (`if:
false`, no cluster, chart path `deploy/helm` did not exist).

## Context

- Release images could not be built off a personal machine: ai-service's similarity
  index, pricing models and vi→en model were gitignored files in one working copy.
- CI built only changed images and never escrow, dispute or job, so no commit had a
  complete `:<sha>` set; promotion pulled per image and failed on the first gap.
- `cd-production.yml` also ran on every published GitHub release — including the
  ai-service artifact release (27/10: failed at `docker pull`, nothing tagged).
- Each environment is one 8 GB VPS running `docker-compose.prod.yml` (ADR-030).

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

## Addendum 2026-12-01: cost of a run

The pipeline above is unchanged (every deployed sha still has all 12 `:<sha>` images); how the
images get there is not. Measured 2026-12-01, minutes billed per job and rounded up, without the deploy job:

| | Before | After |
|---|---|---|
| CD, nothing cached | 69 min, 12 jobs | 18 min, 4 jobs (about 15 without the web cache export below) |
| CD, one Go service changed | 20–42 min (November runs, warm cache) | 3 min |
| CD, no image input changed | 20–42 min, as above | 1 min |
| govulncheck, each night | 37 min, 13 jobs | 4 min, 1 job |

- **Source hash.** `scripts/image-plan.py` hashes what each build reads (git trees of the
  Dockerfile's COPY sources, Dockerfile, build arguments, platforms, digest of every base image)
  and looks for `fdasmart-<c>:src-<hash>`. Found: copied to `:<sha>` inside the registry. Not
  found: built and pushed under both tags. A new Go or OS patch changes the base digest, so it
  still rebuilds. A `src-` tag must never be pushed by hand.
- **One job per group** (Go services, web, ai-service) on the target's native CPU
  (`ubuntu-24.04-arm` when `IMAGE_PLATFORMS=linux/arm64`): no QEMU, pip 710s → 66s.
- **Layer cache**: ai-service reuses its own pushed image (`:buildcache`, inline). No GitHub
  cache export: for web it took 150s and saved 18s.
- **Sparse checkout** without `graphify-out/`, `.agents/`, `docs/design/` (>1 GB): 70–95s → about 5s
  in every job.
- **CI**: Go jobs run for the changed modules only (all 13 ran before); unit tests that
  go-integration repeats run once; a push to main is skipped when its tree equals the PR head
  and that head's CI passed; compose checks run when a file they read changes.
- CD ignores pushes that only touch docs, mobile or graphify-out: such a commit has no images
  and cannot be promoted to production (promote the last one that has).
- A GHCR package first pushed by hand does not let the workflow in
  (`denied: permission_denied: read_package`): see the runbook.
