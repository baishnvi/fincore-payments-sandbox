# Assessment 09 · Containerized financial stack

**Objective (from the brief).** Package the financial services as small, reproducible containers
with a compose stack that can be started from one command, with health checks and safe defaults.

## What was built

| Artifact                  | Contract                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Dockerfile.api`          | Node 22 Alpine, pnpm via Corepack, non-root `fincore`, `/health` check, runs API on 4100             |
| `Dockerfile.analytics`    | Python 3.12 slim, venv, non-root, `/health` check, uvicorn on 8100                                   |
| `Dockerfile.web`          | Node 22 Alpine, `next build` then `next start` on 3100, non-root                                     |
| `Dockerfile.worker`       | Node 22 Alpine, non-root, placeholder `node dist/index.js`                                           |
| `docker-compose.yml`      | Postgres 16, Redis 7, API, analytics, worker, web; named volumes; health-gated `depends_on`          |
| `docker-compose.prod.yml` | Restart policies, limits, `read_only`, dropped capabilities, no published DB ports, env placeholders |
| `.dockerignore`           | Excludes `.env`, dependencies, build output, virtualenvs, docs and local tooling                     |

## Design decisions

- **Deterministic installs.** Every Node Dockerfile enables Corepack and pins
  `pnpm@11.9.0` (the `packageManager` in `package.json`), then runs `pnpm install --frozen-lockfile`.
- **API runtime approach.** `services/api` has no `build` script and `@fincore/shared` exports
  TypeScript source. Rather than claim a `dist/server.js` that does not exist, the API image runs
  `node --import tsx src/server.ts` from `/app/services/api`. When a compiled build is added, switch
  the `CMD` to `node dist/server.js` - the image layout already supports it.
- **Worker contract.** The CMD is `node dist/index.js`, built by
  `pnpm --filter @fincore/worker build`. It reads `DATABASE_URL`; `REDIS_URL` is optional and only
  used for leader election, because correctness comes from PostgreSQL row locks.
- **Analytics contract.** CMD is `uvicorn fincore_analytics.app:app --host 0.0.0.0 --port 8100`
  with `GET /health` and `GET /ready`. The module lives in `services/analytics`.
- **Web contract.** CMD is `next start -H 0.0.0.0 -p 3100`; the package must be `@fincore/web`
  with `build`/`start` scripts.
- **Health gates.** Postgres `pg_isready`, Redis `redis-cli ping`, API `/ready`, analytics `/health`
  and web `/` are used with `depends_on: condition: service_healthy` so dependent services do not
  start against a dead dependency.
- **Small runtime images.** Multi-stage builds keep the package manager and builder out of the
  runtime, copy only the needed workspace packages, use Alpine/slim bases and run as UID 10001.
- **Secrets.** No credentials are baked into images (`.env` is in `.dockerignore`). Local compose
  uses `env_file: .env`; production overrides require values from the environment/secret manager.
  `JWT_SECRET`/`MFA_SECRET` placeholders are rejected by the API itself.

## Acceptance-criteria mapping

| Criterion                       | Evidence                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------- |
| Reproducible container images   | Four multi-stage Dockerfiles with frozen pnpm lockfile / pinned Python wheels |
| One-command stack               | `docker compose up -d --build`; validated with `config --quiet`               |
| Health checks and safe startup  | `healthcheck` blocks and `service_healthy` conditions in compose              |
| Non-root, minimal runtime       | `adduser`/`useradd`, Alpine/slim, selective `COPY --from`                     |
| No secrets in images            | `.dockerignore`, env placeholders, API secret validation                      |
| Production hardening            | `docker-compose.prod.yml` overlay                                             |
| Reviewer can explain and modify | `DEMO.md`, `REVIEW-QA.md`, `PRACTICE-CHANGES.md`                              |

## Known limitations (honest list)

- Docker CLI is installed but the daemon was not running for this agent, so **images were not built**
  and no container was started. Compose/YAML and shell syntax were validated; see `TEST-REPORT.txt`.
- Image builds and container starts are untested here, even though the web build, worker build and
  analytics module were all verified locally outside Docker.
- No cloud deployment, registry push, real secret store or TLS certificate is involved.
- `docker-compose.prod.yml` uses Compose `!override` and therefore needs Compose >= 2.24.
