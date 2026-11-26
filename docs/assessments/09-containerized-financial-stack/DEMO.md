# Demo script · Assessment 09

## 1. Validate without a Docker daemon

```bash
cd /Users/pankaj/baishnviProject
bash -n scripts/*.sh scripts/incident/*.sh
POSTGRES_PASSWORD=LOCAL_ONLY_PLACEHOLDER docker compose -f docker-compose.yml config --quiet
POSTGRES_PASSWORD=LOCAL_ONLY_PLACEHOLDER REDIS_PASSWORD=LOCAL_ONLY_PLACEHOLDER \
  JWT_SECRET=ci_only_jwt_secret_0123456789abcdef0123456789 \
  MFA_SECRET=ci_only_mfa_secret_fedcba9876543210fedcba9876543210 \
  docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet
```

Expected: all commands exit `0` with no output except the `bash -n` confirmation line. These are
placeholder values used only for interpolation; nothing is stored.

## 2. Show the runtime contract of each image

```bash
grep -n '^CMD\|^HEALTHCHECK\|^USER' Dockerfile.api Dockerfile.analytics Dockerfile.web Dockerfile.worker
```

Expected: `USER fincore` in all four, healthchecks on api/analytics/web, and these commands:

```
api       -> node --import tsx src/server.ts
analytics -> uvicorn fincore_analytics.app:app --host 0.0.0.0 --port 8100
web       -> node_modules/.bin/next start -H 0.0.0.0 -p 3100
worker    -> node dist/index.js
```

Say: "The worker is a real process: `make worker-run` builds and runs one outbox cycle."

## 3. Start the full stack (requires Docker daemon)

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=40 api worker
```

Expected: Postgres, Redis, API, analytics and web show `up`; Postgres and Redis report `healthy`,
and API reports `healthy` once `/ready` answers. The worker runs continuously and logs one cycle
per poll interval.

## 4. Prove isolation

```bash
docker compose exec postgres pg_isready -U fincore -d fincore
docker compose exec redis redis-cli ping
curl -fsS http://127.0.0.1:4100/health
curl -fsS http://127.0.0.1:4100/ready
```

Expected: `accepting connections`, `PONG`, `{"status":"ok"}`, `{"status":"ready"}`.

## 5. Show production hardening

```bash
grep -n 'read_only\|cap_drop\|restart\|ports: !override\|resources' docker-compose.prod.yml
```

Expected: restart policies, limits, dropped capabilities, read-only app containers and overridden
database/Redis ports. Then explain the TLS proxy requirement in `deploy/tls-proxy.md`.

## 6. Close with the honest limitation

"Compose manifests, image contracts, the worker build and the local processes are validated;
actual image builds and container starts are pending a running Docker daemon."
