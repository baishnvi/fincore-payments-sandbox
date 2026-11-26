# FinCore - developer commands
# Every target is intentionally short so it can be typed during a review.

PGHOST ?= 127.0.0.1
PGPORT ?= 5432
PGUSER ?= $(shell whoami)
DEV_DB  ?= fincore_dev
TEST_DB ?= fincore_test

.DEFAULT_GOAL := help
.PHONY: help install python-install db-create db-migrate db-seed db-reset test test-api test-python test-web test-worker build-worker typecheck lint format check demo compose-up compose-down smoke web-build analytics-run worker-run

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install Node and Python dependencies
	pnpm install
	$(MAKE) python-install

env: ## Create .env from .env.example with random local secrets
	python3 scripts/generate-env.py

python-install: ## Create the analytics virtualenv and install pytest
	python3 -m venv services/analytics/.venv
	services/analytics/.venv/bin/pip install --disable-pip-version-check -q -e "services/analytics[dev]"

db-create: ## Create local dev + test databases (idempotent)
	@PGHOST=$(PGHOST) PGPORT=$(PGPORT) PGUSER=$(PGUSER) createdb $(DEV_DB) 2>/dev/null || true
	@PGHOST=$(PGHOST) PGPORT=$(PGPORT) PGUSER=$(PGUSER) createdb $(TEST_DB) 2>/dev/null || true

db-migrate: ## Apply pending database migrations
	pnpm db:migrate

db-seed: ## Load synthetic demo data
	pnpm db:seed

db-reset: ## Drop, recreate and re-migrate the development database
	pnpm db:reset

test: ## Run all automated tests (Node and Python)
	pnpm test
	$(MAKE) test-python

test-api: ## Run the API/database test suite only
	pnpm --filter @fincore/api test

test-web: ## Run the front-end component tests
	pnpm --filter @fincore/web test

test-worker: ## Run the outbox/notification worker tests
	pnpm --filter @fincore/worker test

test-python: ## Run the Python calculation and FastAPI tests
	@test -x services/analytics/.venv/bin/python || $(MAKE) python-install
	cd services/analytics && .venv/bin/python -m pytest

build-worker: ## Compile the worker entrypoint to services/worker/dist/index.js
	pnpm --filter @fincore/worker build

web-build: ## Produce the production Next.js build
	pnpm --filter @fincore/web build

analytics-run: ## Start the FastAPI analytics service on port 8100
	cd services/analytics && .venv/bin/python -m uvicorn fincore_analytics.app:app --host 127.0.0.1 --port 8100

worker-run: build-worker ## Run the outbox/notification worker once as a process
	node services/worker/dist/index.js

compose-up: ## Build and start the full local stack
	docker compose up -d --build

compose-down: ## Stop the local stack
	docker compose down

smoke: ## Check the running stack's health endpoints
	bash scripts/smoke.sh

typecheck: ## Type-check every package with no emit
	pnpm typecheck

lint: ## Lint every package
	pnpm lint

format: ## Format the repository with Prettier
	pnpm format

check: lint typecheck test ## The gate used before every milestone

demo: ## Recreate and seed a fresh demo database
	$(MAKE) db-reset
	$(MAKE) db-seed
	@echo ""
	@echo "Demo data ready. Try:"
	@echo "  psql -h $(PGHOST) -p $(PGPORT) -U $(PGUSER) -d $(DEV_DB) -c 'select * from account_balances;'"
