# Practice changes · Assessment 09

Three small changes an evaluator may ask for. Each is a one-file edit with a clear verification.

## Exercise 1 · Give the worker a healthcheck

**Ask:** "Once the worker exists, make Compose wait for it."

**Where:** add a `healthcheck` to the `worker` service in `docker-compose.yml` and change the web
service to depend on it with `condition: service_healthy`.

```
healthcheck:
  test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:4100/health').then(()=>process.exit(0)).catch(()=>process.exit(1))"]
```

In practice a worker should expose its own `/health` or write a heartbeat key in Redis; adapt the
command to reflect the worker's own outbox/notification cycle.

**Prove it:** `docker compose -f docker-compose.yml config --quiet` and `docker compose ps`.

## Exercise 2 · Make production Redis authentication observable

**Ask:** "Show that Redis requires a password in production."

**Where:** `docker-compose.prod.yml` `redis` service: it already passes `--requirepass` and sets
`REDISCLI_AUTH` for the healthcheck. Change the healthcheck to
`['CMD-SHELL', 'redis-cli ping | grep -q PONG']` and verify.

**Prove it:** with the overlay up, `docker compose exec redis redis-cli ping` must fail without the
password and succeed with `REDISCLI_AUTH` set.

## Exercise 3 · Add a proxy service

**Ask:** "Put a TLS-terminating proxy in front of web and api."

**Where:** add a `proxy` service to both compose files using an nginx or Caddy image and a mounted
config from `deploy/`, publish only 80/443, and remove the 3100/4100 publications in the overlay
with `ports: !override []`.

**Prove it:** `curl -k https://localhost/health` reaches the API through the proxy; direct
`curl http://127.0.0.1:4100/health` fails from outside the Compose network.

**Caution:** never add a certificate or private key to the repository; mount it from a secret store.
