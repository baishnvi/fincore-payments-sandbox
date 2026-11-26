# Review questions · Assessment 09

**1. Why multi-stage builds?**
The builder has the package manager, compilers and full dependency tree; the runtime stage copies
only what is needed, reducing size and attack surface.

**2. Why is pnpm pinned twice (Corepack and `--frozen-lockfile`)?**
Corepack fixes the package-manager version; the frozen lockfile fixes dependency versions. Together
they make the image reproducible.

**3. Why does the API use tsx instead of compiled JS?**
There is no `build` script in `services/api` and `@fincore/shared` exports `.ts` source. Using tsx
matches the code that actually exists. The Dockerfile documents the switch to `node dist/server.js`
once a build is added.

**4. What is the worker contract?**
`services/worker/src/index.ts` builds to `dist/index.js` via `tsconfig.build.json`; the image CMD is
`node dist/index.js`. It reads `DATABASE_URL` and uses `REDIS_URL` only for optional leader
election. Correctness comes from PostgreSQL `FOR UPDATE SKIP LOCKED`, so it also runs without Redis.

**5. Why non-root containers?**
A process compromise should not immediately own the host filesystem. All images create and switch to
a dedicated `fincore` user; production also drops capabilities and sets `no-new-privileges`.

**6. What is the difference between `/health` and `/ready`?**
`/health` is liveness ("the process is up"); `/ready` runs `SELECT 1` against Postgres ("the process
can serve requests"). Compose uses `/ready` for the API health check so dependencies are genuinely
usable.

**7. How does startup ordering work?**
Long-form `depends_on` with `condition: service_healthy` for Postgres/Redis and the API. Compose
does not start the API until its dependencies pass their own checks.

**8. Why named volumes?**
Postgres data and Redis append-only data must survive container recreation. Anonymous or bind
mounts would risk accidental data loss.

**9. What changes in production?**
Restart policies, resource limits, read-only root filesystems with a small `/tmp`, dropped
capabilities, no published Postgres/Redis ports, and secrets injected from the environment rather
than `.env`.

**10. Why is `!override` used for ports?**
Compose normally merges lists by appending. `ports: !override []` removes the development host port
publications; this requires Compose >= 2.24.

**11. Where are credentials kept?**
Nowhere in the repository. `.dockerignore` excludes `.env`; local compose reads it at runtime;
production expects a secret manager. The API rejects `CHANGE_ME_*` and short secrets at startup.

**12. What was actually validated?**
`bash -n` on scripts, both `docker compose config --quiet` invocations and PyYAML parsing of the
workflows. **No image was built and no container started** because the Docker daemon was not
running. See `TEST-REPORT.txt`.
