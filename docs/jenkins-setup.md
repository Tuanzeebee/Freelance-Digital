# Jenkins setup — Freelance Digital

End-to-end guide for spinning up a Jenkins CI/CD stack that runs the pipeline
defined in [`/Jenkinsfile`](../Jenkinsfile). GitHub Actions remains the
primary CI; Jenkins is added in parallel for self-hosted deployments and
manual production gating.

The pipeline runs every language toolchain (Node, Go, Python, Hardhat) inside
ephemeral Docker containers, so the Jenkins agent only needs Docker — there
is nothing to install on the host PATH. This is the recommended layout
whether your agent runs on Linux or Windows.

---

## 1. Install Jenkins

### Option A — Docker (recommended, works on Linux / macOS / Windows + Docker Desktop)

From the repo root:

```bash
docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml up -d
docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml logs -f jenkins
```

Then open <http://localhost:8080> and follow the wizard. Use the password
printed in the log to unlock the controller:

```bash
docker exec freelance-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

After the wizard:

1. Choose **Install suggested plugins**.
2. Create the first admin user.
3. Open *Manage Jenkins → Plugins → Available plugins* and verify every
   plugin from [`plugins.txt`](../infrastructure/jenkins/plugins.txt) is
   installed (the file is mounted into the controller at boot so they should
   already be present).

### Option B — Native install on Windows

If you must run the controller natively on Windows, install the LTS MSI from
<https://www.jenkins.io/download/> and use **Docker Desktop** + the WSL2
backend so the build agent (see step 2) can still launch Linux containers.
Do **not** try to run Node / Go / Python directly on a Windows agent — keep
those inside Docker to avoid PATH and line-ending issues.

---

## 2. Connect the build agent

The pipeline expects an agent labelled `docker-agent` (or simply `any` agent
that has the Docker CLI on its PATH and access to a Docker daemon).

If you used **Option A**, the agent container is already started by the
compose file but it needs a JNLP secret:

1. In the Jenkins UI go to *Manage Jenkins → Nodes → New Node*.
2. Name: `docker-agent`, Type: **Permanent Agent**, Remote root:
   `/home/jenkins/agent`, Launch method: **Launch by connecting it to the
   controller**, Labels: `docker linux`.
3. Save, then click the new node to see the JNLP secret.
4. Inject the secret into the agent container:
   ```bash
   echo "JENKINS_SECRET=<paste-secret>" > infrastructure/jenkins/.env.agent
   docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml \
     --env-file infrastructure/jenkins/.env.agent up -d agent
   ```
   The `.env.agent` file is already gitignored — do not commit it.
5. Reload the node page; status should switch to **Connected**.

---

## 3. Install required plugins

The controller image bakes in the plugins listed in
[`plugins.txt`](../infrastructure/jenkins/plugins.txt) at build time (via
`jenkins-plugin-cli` in `Dockerfile.controller`). The list is intentionally
minimal — it covers everything the pipeline in `/Jenkinsfile` actually
uses. Suggested extras (install via *Manage Jenkins → Plugins* if you want
them) are listed below for reference. The pipeline depends on:

| Plugin id | Why we need it |
| --- | --- |
| `workflow-aggregator` | Declarative + Scripted Pipeline runtime. |
| `pipeline-stage-view` / `pipeline-graph-view` | Stage timeline in the UI. |
| `pipeline-utility-steps` | `readJSON`, `findFiles`, etc. |
| `blueocean` | Nicer pipeline visualisation (optional but free). |
| `git`, `github`, `github-branch-source` | Repo checkout + webhook trigger. |
| `pipeline-multibranch-defaults` | Multibranch job using the in-repo Jenkinsfile. |
| `basic-branch-build-strategies` | Build only PRs / pushes you care about. |
| `credentials`, `credentials-binding`, `plain-credentials`, `ssh-credentials` | Secrets in pipeline. |
| `docker-workflow`, `docker-plugin`, `docker-compose-build-step` | Docker steps. |
| `ansicolor`, `timestamps`, `build-timeout`, `ws-cleanup`, `build-discarder` | Pipeline UX + housekeeping (referenced in the `options { ... }` block). |
| `matrix-auth`, `role-strategy` | Fine-grained permissions for staging vs production deploy. |
| `slack`, `email-ext` | Notifications (enable whichever you use). |
| `configuration-as-code` | Optional JCasC if you want to version the controller config. |
| `junit`, `htmlpublisher`, `warnings-ng` | Test reports + lint summaries. |

---

## 4. Create credentials

In *Manage Jenkins → Credentials → System → Global credentials*, add the
following. The **ID** column is what the Jenkinsfile references — match
them exactly.

| ID | Kind | What goes in it | Used in stage |
| --- | --- | --- | --- |
| `github-pat` | Username + Password | GitHub username + a fine-scoped PAT (`repo` + `read:packages`). Required for private repos and to push images to GHCR. | Checkout + Push images |
| `docker-registry` | Username + Password | Registry user + token. For GHCR: username = your GitHub login, password = a PAT with `write:packages`. | Push images |
| `staging-env` | Secret file | The `.env` for staging (DB URLs, RabbitMQ creds, JWT secret, etc.). | Deploy staging |
| `production-env` | Secret file | The `.env` for production. **Restrict access** via role-strategy. | Deploy production |
| `slack-webhook` *(optional)* | Secret text | Slack incoming-webhook URL for build notifications. | Post actions |

> **Never** put raw secrets in environment variables of the controller. Always
> wrap them with `withCredentials([...])` so they appear as `***` in logs.

---

## 5. Configure the pipeline job

Use a **Multibranch Pipeline** so every branch with a Jenkinsfile is built
automatically.

1. *Dashboard → New Item → Multibranch Pipeline* — name it `freelance-digital`.
2. **Branch Sources → Add source → GitHub**:
    - Credentials: `github-pat`.
    - Owner: `Tuanzeebee`, Repository: `Freelance-Digital`.
    - Behaviours: keep the default plus **Filter by name (with wildcards)**
      and set Include = `main dev/staging feature/* fix/* hotfix/*`.
3. **Build Configuration**:
    - Mode: **by Jenkinsfile**.
    - Script path: `Jenkinsfile`.
4. **Scan Multibranch Pipeline Triggers**: every 5 minutes — or set up a
   GitHub webhook to `http://<jenkins-host>:8080/github-webhook/` for instant
   builds.
5. Save. The first scan will discover branches and queue an initial build.

### GitHub webhook (recommended)

In your GitHub repo: *Settings → Webhooks → Add webhook*

- Payload URL: `http://<your-jenkins>/github-webhook/`
- Content type: `application/json`
- Events: **Just the push event** (plus *Pull requests* if you want PR builds).
- Secret: optional; set `Hudson.security.GlobalMatrixAuthorizationStrategy`
  if you do.

---

## 6. Pipeline behaviour

| Branch / parameter | What runs |
| --- | --- |
| Any feature branch | Lint + test + build images. No push, no deploy. |
| `dev/staging` | Lint + test + build + push images + `Deploy staging` + health check. |
| `main` | Lint + test + build + push images, then a **manual approval gate**, then `Deploy production` + health check. |
| Manual: `DEPLOY_ENV=staging` | Forces a staging deploy from any branch. |
| Manual: `DEPLOY_ENV=production` | Forces a production deploy (still gated). |
| Manual: `DEPLOY_ENV=none` | Build & test only, even on `main`. |
| Manual: `SKIP_TESTS=true` | Emergency rebuild without re-running tests. |
| Manual: `PUSH_IMAGES=true` | Push images from a feature branch (e.g. for QA). |
| Manual: `FORCE_REBUILD=true` | `docker compose build --no-cache`. |

### Health check

After every deploy the pipeline runs `make health`, which hits `/health` on
each service via `scripts/health-check.sh`. A non-2xx response on any service
fails the build and triggers `post.failure`, which:

1. Tails the last 500 log lines from the CI compose project plus staging and
   production into `logs/*.log`.
2. Archives those logs as build artifacts.

### Cleanup

The `post.cleanup` block tears down only the **ephemeral CI** compose
project (`freelance-ci-<build-number>`). The running `freelance-staging` and
`freelance-prod` projects are never touched by cleanup — only by their own
deploy stages.

---

## 7. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Controller image build hangs at `jenkins-plugin-cli` with `mirror.<x>.com:443 Network is unreachable` | Your network blocks the Jenkins mirror that `updates.jenkins.io` happens to redirect you to. Pick a different mirror by setting `JENKINS_UC_DOWNLOAD` in `Dockerfile.controller` to a reachable archive (e.g. `https://archives.jenkins.io/plugins`), **or** delete the `jenkins-plugin-cli` `RUN` step in `Dockerfile.controller` and install plugins from the Jenkins *Manage Plugins* UI after first boot. |
| `apt-get install … docker-ce-cli=5:…-* : has no installation candidate` while building the agent | A pinned Docker CLI version is no longer published for the agent base image's Debian release. The repo ships with the pin removed and the base image pinned to `bookworm-jdk21`; if you hit this on a fork, mirror those changes in `Dockerfile.agent`. |
| `docker: command not found` in a stage | The agent doesn't have the Docker CLI. Rebuild `Dockerfile.agent` or install Docker on the host. |
| `permission denied while trying to connect to the Docker daemon socket` | The agent user isn't in the `docker` group, or the socket has a different gid than the image expects. Add `--group-add` for the agent's docker gid. |
| Pipeline hangs at `Approve production deploy` | The `input` step is waiting for a user to click *Deploy* in the UI; defaults to 30 min before timing out. |
| `manifest unknown` when pushing images | The `Tag images` stage couldn't find a compose-built image. Make sure `docker-compose.yml` actually builds the service (i.e. has a `build:` block, not just `image:`). |
| Slow first build | The first build pulls Node / Go / Python base images. Subsequent builds reuse the local layer cache. |

---

## 8. What lives where

```
.
├── Jenkinsfile                              ← Declarative pipeline (root).
├── scripts/health-check.sh                  ← Used by `make health`.
├── infrastructure/jenkins/
│   ├── docker-compose.jenkins.yml           ← Controller + agent.
│   ├── Dockerfile.controller                ← Controller image (LTS + plugins baked in).
│   ├── Dockerfile.agent                     ← Agent image (jdk21 + docker CLI).
│   ├── plugins.txt                          ← Plugin list baked into the controller image.
│   └── README.md
└── docs/jenkins-setup.md                    ← This document.
```
