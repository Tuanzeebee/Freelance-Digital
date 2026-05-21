SHELL := /bin/bash

.PHONY: help up down logs ps build clean web mobile contracts \
	gateway user asset blockchain ai notification \
	lint test fmt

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
