# TLS reverse proxy policy

FinCore services listen on plain HTTP inside the Compose network. A reverse proxy must terminate
TLS at the edge and be the only public entry point:

```
Internet --HTTPS--> reverse proxy --HTTP--> web:3100 (UI)
                                       `--> api:4100 (/api, /health, /ready)
```

Rules:

1. Never publish `postgres:5432`, `redis:6379` or `analytics:8100` to the internet. The production
   overlay removes the database and Redis port publications.
2. Redirect HTTP to HTTPS; use HSTS only after the certificate is known good.
3. Keep request body limits aligned with the API's `64kb` JSON limit.
4. Do not store certificates or private keys in this repository; mount them from a secret store.
5. `GET /health` is liveness; `GET /ready` checks the database. Route both only to the proxy's
   private health path, not to the public API namespace.

No proxy container, domain or certificate is included in this project. This is a documented
deployment requirement, not a deployed component.
