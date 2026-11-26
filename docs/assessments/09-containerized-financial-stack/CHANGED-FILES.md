# Files added by Assessment 09

No files outside this list were added or changed by this assessment.

| File                            | Purpose                                                            |
| ------------------------------- | ------------------------------------------------------------------ |
| `.dockerignore`                 | Keeps secrets, dependencies and build output out of build contexts |
| `Dockerfile.api`                | Multi-stage API image, tsx runtime, non-root, healthcheck          |
| `Dockerfile.analytics`          | Multi-stage FastAPI/uvicorn image, non-root, healthcheck           |
| `Dockerfile.web`                | Multi-stage Next.js build with `next start` runtime                |
| `Dockerfile.worker`             | Placeholder worker image with `node dist/index.js` CMD             |
| `docker-compose.yml`            | Seven-service local stack with health-gated dependencies           |
| `docker-compose.prod.yml`       | Production hardening overlay                                       |
| `deploy/README.md`              | Deployment sequence and honesty note                               |
| `deploy/production.env.example` | Variable names only, placeholder values                            |
| `deploy/tls-proxy.md`           | TLS termination policy                                             |
| `docs/runbooks/deployment.md`   | Operational deployment runbook                                     |
| This folder                     | Six standard assessment evidence files                             |

## Scope of this evidence

This folder documents the container and compose artifacts. Root-level files (`README.md`,
`Makefile`, `.env.example`, `docs/assessments/README.md`) are kept current by the final integration
pass; application source is evidenced in its own assessment folders.
