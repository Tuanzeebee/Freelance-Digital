SHELL := /bin/bash

.PHONY: help up up-assets up-full up-dev ai-artifacts down logs ps build clean clean-volumes web mobile contracts \
	gateway user asset escrow job matching-backfill seed-demo blockchain ai notification \
	lint test fmt health mem migrate-up migrate-down \
	jenkins-up jenkins-down jenkins-logs \
	deploy-staging deploy-production

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ---------- Docker compose (local all-in-one) ----------
up: ## Start core services only (see profiles in docker-compose.yml)
	docker compose up -d --build

up-assets: ai-artifacts ## Core + asset pipeline (asset-worker, ClamAV, ai-service): needed for uploads
	docker compose --profile worker --profile ai up -d --build

up-full: ai-artifacts ## Start every service (all compose profiles)
	docker compose --profile full up -d --build

# ai-service's index, pricing models and vi->en model: the release pinned by
# services/ai-service/artifacts.lock (no download when .artifacts/ai-service already matches).
ai-artifacts: ## Fetch + verify the ai-service runtime artifacts (needs gh auth login)
	bash scripts/ai-artifacts.sh fetch

# Everything except obs (prometheus/grafana/loki) and the web container (~0.75GB less):
# run the UI with `make web`. Reuses existing images — the --build of up-full is what
# fills WSL with page cache — so pass BUILD=1 after changing service code.
up-dev: ai-artifacts ## Dev stack: up-full minus obs + web container, no rebuild (BUILD=1 to rebuild)
	docker compose --profile worker --profile ai --profile chain up -d $(if $(BUILD),--build)

down: ## Stop all services
	docker compose --profile full down

logs: ## Tail logs from all services
	docker compose --profile full logs -f --tail=200

ps: ## Show container status
	docker compose --profile full ps

build: ai-artifacts ## Build all docker images
	docker compose --profile full build --pull

clean: ## Stop and remove containers (keeps DB/MinIO/KYC volumes)
	docker compose --profile full down --remove-orphans

clean-volumes: ## DESTRUCTIVE: also delete postgres/minio/kyc/meili/clamav volumes
	docker compose --profile full down -v --remove-orphans

# ---------- Per-service shortcuts ----------
web: ## Run the Next.js web app
	cd apps/web && npm run dev

mobile: ## Run the Flutter mobile app
	cd apps/mobile && flutter run

contracts: ## Compile + test Solidity contracts
	cd contracts && npx hardhat test

gateway: ## Run api-gateway locally
	cd services/api-gateway && go run ./

user: ## Run user-service locally
	cd services/user-service && go run ./

matching-backfill: ## Emit profile.match_card for every profile (rebuilds the ai-service freelancer index)
	docker compose -p freelance-digital exec -T postgres psql -U freelance -d freelance < services/user-service/scripts/backfill_match_cards.sql

seed-demo: ## Demo freelancers, clients, jobs and proposals on the local dev stack (password Demo-Password-2026)
	python scripts/seed_demo.py

asset: ## Run asset-service locally
	cd services/asset-service && go run ./

escrow: ## Run escrow-service locally (orders, QR + wallet payments)
	cd services/escrow-service && go run ./

dispute: ## Run dispute-service locally (Module 06, ADR-006)
	cd services/dispute-service && go run ./

job: ## Run job-service locally (job posting, ADR-008)
	cd services/job-service && go run ./

blockchain: ## Run blockchain-service locally
	cd services/blockchain-service && go run ./

ai: ## Run ai-service locally
	cd services/ai-service && uvicorn main:app --reload --port 8084

notification: ## Run notification-service locally
	cd services/notification-service && go run ./

# ---------- Quality ----------
lint: ## Lint everything via turbo
	npx turbo run lint

typecheck: ## Typecheck everything via turbo
	npx turbo run typecheck

test: ## Test everything via turbo
	npx turbo run test

# ---------- Health & deploy ----------
health: ## Health-check every service (uses scripts/health-check.sh)
	bash scripts/health-check.sh

mem: ## Read-only RAM snapshot to mem-audit/ (LABEL=name; Windows side: scripts/mem-snapshot.ps1)
	bash scripts/mem-snapshot.sh "$(or $(LABEL),snapshot)"

# ---------- Database migrations ----------
# Migrations are run with golang-migrate (see CLAUDE.md). Each Go service that
# owns its own schema keeps its migration files under services/<name>/migrations.
# These targets iterate every services/*/migrations directory that actually
# exists and applies / rolls back through `migrate` against $DATABASE_URL.
# All services share one database, so each keeps its own version table
# (<service>_schema_migrations). With the default shared schema_migrations the
# version numbers of different services collide and migrations are silently
# skipped. $DATABASE_URL must already carry a '?' query string.
# user-service goes first: it owns accounts, which other services reference.
migrate-up: ## Apply all up migrations across every service
ifneq ($(filter Windows_NT,$(OS))$(findstring cmd.exe,$(COMSPEC)$(ComSpec)),)
	powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/migrate.ps1 -Direction up
else
	@for dir in services/user-service/migrations $$(ls -d services/*/migrations | grep -v /user-service/); do \
	  [ -d "$$dir" ] || continue; \
	  table=$$(basename $$(dirname "$$dir") | tr - _)_schema_migrations; \
	  echo "==> migrate up: $$dir ($$table)"; \
	  migrate -path "$$dir" -database "$${DATABASE_URL:-postgres://freelance:freelance@localhost:5432/freelance?sslmode=disable}&x-migrations-table=$$table" up || exit 1; \
	done
endif

migrate-down: ## Roll back the most recent migration in every service
ifneq ($(filter Windows_NT,$(OS))$(findstring cmd.exe,$(COMSPEC)$(ComSpec)),)
	powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/migrate.ps1 -Direction down
else
	@for dir in services/*/migrations; do \
	  [ -d "$$dir" ] || continue; \
	  table=$$(basename $$(dirname "$$dir") | tr - _)_schema_migrations; \
	  echo "==> migrate down: $$dir ($$table)"; \
	  migrate -path "$$dir" -database "$${DATABASE_URL:-postgres://freelance:freelance@localhost:5432/freelance?sslmode=disable}&x-migrations-table=$$table" down 1 || exit 1; \
	done
endif

# Release images are built off the server and pulled there (docker-compose.images.yml);
# server deploys add docker-compose.prod.yml (restart policies, private ports, prod env;
# variables in .env.production.example, plus IMAGE_REGISTRY and IMAGE_TAG).
IMAGES_COMPOSE := docker compose -f docker-compose.yml -f docker-compose.images.yml --profile full
PROD_COMPOSE := docker compose -f docker-compose.yml -f docker-compose.images.yml -f docker-compose.prod.yml --profile full

images-push: ai-artifacts ## Build + push release images, NOT on the server (IMAGE_REGISTRY=ghcr.io/<owner> IMAGE_TAG=<sha>)
	$(IMAGES_COMPOSE) build --pull
	$(IMAGES_COMPOSE) push

deploy-staging: ## Pull + start the freelance-staging project, no build (needs .env.staging)
	$(PROD_COMPOSE) -p freelance-staging --env-file .env.staging pull
	$(PROD_COMPOSE) -p freelance-staging --env-file .env.staging up -d --no-build --remove-orphans

deploy-production: ## Pull + start the freelance-prod project, no build (needs .env.production)
	$(PROD_COMPOSE) -p freelance-prod --env-file .env.production pull
	$(PROD_COMPOSE) -p freelance-prod --env-file .env.production up -d --no-build --remove-orphans

# ---------- Jenkins (self-hosted) ----------
jenkins-up: ## Start self-hosted Jenkins controller + agent
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml up -d

jenkins-down: ## Stop Jenkins
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml down

jenkins-logs: ## Tail Jenkins controller logs
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml logs -f jenkins
