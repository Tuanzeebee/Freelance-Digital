SHELL := /bin/bash

.PHONY: help up down logs ps build clean web mobile contracts \
	gateway user asset blockchain ai notification \
	lint test fmt health \
	jenkins-up jenkins-down jenkins-logs \
	deploy-staging deploy-production

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ---------- Docker compose (local all-in-one) ----------
up: ## Start all services locally
	docker compose up -d --build

down: ## Stop all services
	docker compose down

logs: ## Tail logs from all services
	docker compose logs -f --tail=200

ps: ## Show container status
	docker compose ps

build: ## Build all docker images
	docker compose build

clean: ## Stop and remove containers + volumes
	docker compose down -v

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

asset: ## Run asset-service locally
	cd services/asset-service && go run ./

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

deploy-staging: ## docker compose up the freelance-staging project (needs .env.staging)
	docker compose -p freelance-staging --env-file .env.staging up -d --build --remove-orphans

deploy-production: ## docker compose up the freelance-prod project (needs .env.production)
	docker compose -p freelance-prod --env-file .env.production up -d --build --remove-orphans

# ---------- Jenkins (self-hosted) ----------
jenkins-up: ## Start self-hosted Jenkins controller + agent
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml up -d

jenkins-down: ## Stop Jenkins
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml down

jenkins-logs: ## Tail Jenkins controller logs
	docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml logs -f jenkins
