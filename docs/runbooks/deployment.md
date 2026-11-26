# Runbook · deployment

**Scope.** Local Compose deployment of the FinCore stack. No cloud provider, no real secret store
and no production traffic are involved in this project. The steps below are the ones a reviewer
can execute; a real deployment substitutes a secret manager and a TLS proxy.

**Fictional operational targets** (for discussion, not measured): RTO 30 minutes, RPO 15 minutes,
health-check interval 30s, three consecutive failures before restart.

## Preconditions

```bash
cd /Users/pankaj/baishnviProject
cp .env.example .env          # if you do not already have one; never commit it
# Replace JWT_SECRET and MFA_SECRET with locally generated values:
openssl rand -hex 32
# Add POSTGRES_PASSWORD and REDIS_PASSWORD as local placeholders in .env.
docker compose version        # >= 2.24 for the production overlay
bash -n scripts/*.sh
docker compose -f docker-compose.yml config --quiet
```

The API refuses to start when JWT/MFA secrets are `CHANGE_ME_*` or shorter than 32 characters.
That is intentional: a placeholder must never be mistaken for a deployed secret.

## First deployment

```bash
docker compose up -d --build postgres redis
docker compose run --rm api pnpm db:migrate
docker compose up -d --build api analytics worker web
bash scripts/smoke.sh
docker compose ps
```

Notes:

- `depends_on: condition: service_healthy` prevents the API from starting before Postgres and
  Redis answer their health checks.
- The worker entrypoint is built by `pnpm --filter @fincore/worker build` into
  `services/worker/dist/index.js`; the image CMD runs it directly.
- The analytics module `fincore_analytics.app:app` is part of `services/analytics` and exposes
  `/health` and `/ready` on port 8100.

## Production-shaped overlay

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

The overlay adds restart policies, `read_only` app containers with a small writable `/tmp`,
`cap_drop: ALL`, `no-new-privileges`, resource limits, and removes published Postgres/Redis ports.
JWT/MFA/Redis passwords must come from the deployment environment or a secret manager; nothing is
read from a file in the repository.

**TLS note:** terminate HTTPS at a reverse proxy (Caddy/Traefik/nginx) in front of `web:3100` and
`api:4100`. Do not publish 4100 or 8100 directly to the internet. Certificates are not stored here.

## Routine release

```bash
bash scripts/backup.sh                 # pre-deploy backup, verify with pg_restore --list
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build api web worker analytics
bash scripts/smoke.sh
```

For tagged releases, `.github/workflows/release.yml` builds every image. It pushes only when
`REGISTRY_URL` and `REGISTRY_TOKEN` are configured as secrets; otherwise tags stay on the runner.

## Verification

```bash
curl -fsS http://127.0.0.1:4100/health     # {"status":"ok"}
curl -fsS http://127.0.0.1:4100/ready      # {"status":"ready"}
curl -fsS http://127.0.0.1:8100/health     # analytics 200
bash scripts/smoke.sh                      # all three checks
DATABASE_URL=postgres://... bash scripts/check-migrations.sh
```

## Rollback

```bash
# Registry deployment: point the compose `image:` at the previous tag, then
docker compose up -d --no-deps api web worker

# Local deployment: restore the previous Dockerfile/compose content from your
# own copy, then rebuild.
docker compose up -d --build api web worker
bash scripts/smoke.sh
```

Because there is no git repository locally, there is no `git checkout` rollback. Keep a copy of
the last known-good manifests or image tag. Never roll back a schema by restoring an old migration
file; add a compensating migration instead (see `docs/governance/change-process.md`).

## Failure signatures

| Symptom                       | First check                                                        |
| ----------------------------- | ------------------------------------------------------------------ |
| API unhealthy, `/ready` fails | `docker compose logs --tail=100 api`; database URL and credentials |
| API exits with config error   | `JWT_SECRET` / `MFA_SECRET` placeholder or too short               |
| Analytics unhealthy           | `fincore_analytics.app:app` module and `/health` route             |
| Web 500 after build           | `pnpm --filter @fincore/web build` logs; `.next` copied into image |
| Migration checksum failure    | `bash scripts/check-migrations.sh`; add a new migration            |
