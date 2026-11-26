# Deployment artifacts

This directory documents **how** FinCore would be deployed. It contains no credentials and
performs no deployment. All commands are simulated locally with Docker Compose.

| File                     | Purpose                                                            |
| ------------------------ | ------------------------------------------------------------------ |
| `production.env.example` | Names of variables a secret manager must supply; placeholders only |
| `tls-proxy.md`           | Reverse proxy / TLS termination policy and a local mock example    |

## Deploy sequence (documented, not executed against a cloud)

```bash
cd /Users/pankaj/baishnviProject
bash scripts/backup.sh
docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
bash scripts/smoke.sh
```

No region, cluster, domain, certificate or cloud account is configured. The "production" overlay
is a local hardening exercise: restart policies, resource limits, dropped capabilities, read-only
app filesystems and no published database ports.
