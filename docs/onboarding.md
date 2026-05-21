# Developer onboarding — clone, pull, run

Quick reference for every command you actually type day-to-day. Pin this in
your editor / browser. The `make` targets are the source of truth — see
`make help` for the full list at any time.

---

## 0. Prerequisites (install once per machine)

| Tool | Version | Why |
| --- | --- | --- |
| Docker Engine + Compose plugin | 24+ / v2 | Everything runs in containers |
| `make` | any | Shortcut runner |
| Node.js | 20.x | Only needed if you run `apps/web` outside Docker |
| Go | 1.22 | Only needed if you run Go services outside Docker |
| Python | 3.12 | Only needed if you run `ai-service` outside Docker |
| Flutter | 3.22.x | Only needed for `apps/mobile` work |
| `git` | any | obvious |

If you stay in Docker (`make up`) you only need **Docker + make + git**. Native
SDKs are only required if you run a service directly with `make web`,
`make gateway`, `make ai`, etc.

---

## 1. First time on a fresh clone

```bash
git clone https://github.com/Tuanzeebee/Freelance-Digital.git
cd Freelance-Digital

# Copy env templates (if you have one — otherwise skip)
cp .env.example .env 2>/dev/null || true

# Start the whole stack
make up

# Wait ~30s for everything to come up, then verify
make ps          # all containers should be Up (healthy)
make health      # every /health endpoint should return OK
```

Open <http://localhost:3000> for the web app; the API gateway is at
<http://localhost:8080>; full port map is in [`README.md`](../README.md#ports).

---

## 2. After `git pull` — the standard refresh

Use this every time you pull new commits. Pick the option that matches what
changed:

### 2.1 Code only changed (no new deps, no migrations)

```bash
git pull --ff-only

# Rebuild the affected images and restart in-place
make up          # docker compose up -d --build (smart, skips unchanged)
make health
```

### 2.2 Dependencies changed (`go.mod`, `package.json`, `requirements.txt`, `pubspec.yaml`)

```bash
git pull --ff-only

# Force a clean image rebuild so the new deps land
make build       # docker compose build
make up
make health
```

### 2.3 Database schema changed (new migration file)

```bash
git pull --ff-only
make build
make up
make migrate-up  # apply new migrations
make health
```

### 2.4 Something is broken / weird (cold reset)

```bash
git pull --ff-only

# Nuke containers + volumes (DESTROYS local DB data — staging/prod untouched)
make clean

make build
make up
make migrate-up
make health
```

### 2.5 Branch switch (different feature branch)

```bash
git fetch origin
git switch <branch>
make up          # rebuild diffs and restart
make health
```

---

## 3. Daily dev loop

```bash
# Start the dependencies you DON'T touch (DB, queue, cache, etc.)
make up

# Then run the service you ARE editing natively for fast reloads
make web         # Next.js dev server with HMR on :3000
make gateway     # api-gateway with `go run`
make ai          # ai-service with uvicorn --reload
```

Logs:

```bash
make logs                                       # all services, tail
docker compose logs -f api-gateway              # one service, tail
docker compose logs --tail=200 user-service     # last 200 lines
```

Restart a single service:

```bash
docker compose restart asset-service
```

---

## 4. Before you push

Run the same checks CI will run. These must pass locally before opening a PR:

```bash
make lint        # turbo lint across all workspaces
make typecheck   # turbo typecheck across all workspaces
make test        # turbo test across all workspaces

# Backend-specific quick checks
( cd services/api-gateway && go vet ./... && go build ./... )
( cd services/ai-service && python -c "import main; print('ok')" )

# Smart contracts
( cd contracts && npx hardhat compile && npx hardhat test )
```

Conventional commits (enforced by review, see `CLAUDE.md`):

```bash
git checkout -b feature/<short-name>
git add -p
git commit -m "feat(asset-service): add IPFS upload handler"
git push -u origin feature/<short-name>
gh pr create   # or open the URL printed by git push
```

Branch naming:
- `feature/*` — new feature
- `fix/*` — bug fix
- `hotfix/*` — production hotfix
- Never push directly to `main` or `develop`.

---

## 5. Cheat sheet

| You want to… | Command |
| --- | --- |
| List every make target | `make help` |
| Start full stack | `make up` |
| Stop full stack | `make down` |
| Stop + delete data | `make clean` |
| Tail all logs | `make logs` |
| Status of containers | `make ps` |
| Run smart contract tests | `make contracts` |
| Lint / typecheck / test everything | `make lint && make typecheck && make test` |
| Check every service health | `make health` |
| Start Jenkins (self-hosted CI) | `make jenkins-up` |
| Stop Jenkins | `make jenkins-down` |
| Deploy to staging via compose | `make deploy-staging` |
| Deploy to production via compose | `make deploy-production` |

---

## 6. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `port is already allocated` on `make up` | Another process owns the port. `make down`, then check with `lsof -i :3000` (or the offending port) and kill the owner. |
| `make health` reports a service is down | `docker compose logs <service>` to see why it crashed. Common causes: DB not ready, env var missing, migration not applied. |
| Web app shows stale JS / CSS after pull | `make build` to force a rebuild of the `web` image, then `make up`. |
| `npm install` fails in `apps/web` | Delete `apps/web/node_modules` and the root `node_modules` (if any), then `make build`. |
| `pip install` fails for `ai-service` | Delete the `ai-service` image (`docker image rm freelance-digital-ai-service`) then `make build`. |
| Go service complains about `go.sum` | `cd services/<name> && go mod tidy && go mod download`. Commit the updated `go.sum`. |
| DB connection refused | Postgres takes ~5s to become healthy. Re-run `make health` after a moment, or `docker compose logs postgres` to confirm it actually started. |
| Need to wipe local data and start over | `make clean && make build && make up && make migrate-up` |

For the Jenkins side of things (self-hosted CI), see
[`docs/jenkins-setup.md`](./jenkins-setup.md).
