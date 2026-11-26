# Demo script · Assessment 11

## 1. Inspect the pipeline

```bash
sed -n '1,120p' .github/workflows/ci.yml
grep -n 'run:' .github/workflows/ci.yml
```

Expected: each gate is an explicit command (lint, typecheck, migrate, checksum, tests, build checks).
Say: "The same commands are in the PR checklist."

## 2. Prove migration integrity locally

```bash
set -a; . ./.env; set +a
bash scripts/check-migrations.sh
```

Expected: `PASS: applied migrations match their files.` Pending migrations are reported as INFO,
not as failures.

## 3. Prove tamper detection without touching the repository

```bash
tmp=$(mktemp -d)
cp db/migrations/*.sql "$tmp/"
printf '\n-- simulated edit\n' >> "$tmp/0001_core_schema.sql"
set -a; . ./.env; set +a
MIGRATIONS_DIR="$tmp" bash scripts/check-migrations.sh; echo "exit status: $?"
rm -rf "$tmp"
```

Expected: `FAIL: migration 0001_core_schema was modified after being applied` and exit status 1.
This is the exact output preserved in `TEST-REPORT.txt`.

## 4. Show audits and secret policy

```bash
grep -n 'pnpm audit\|pip-audit\|gitleaks' .github/workflows/security.yml
```

Expected: `pnpm audit --audit-level=high`, best-effort `pip-audit`, and a gitleaks step with
`fetch-depth: 0`. Explain the no-git exception: the policy exists but there is no local history to
scan.

## 5. Show release does not auto-publish

```bash
grep -n 'push:\|REGISTRY\|tags:' .github/workflows/release.yml
```

Expected: `push: ${{ env.REGISTRY != '' }}` and conditional tag prefix. Without registry secrets,
images get local tags such as `fincore-api:v1.0.0`.

## 6. Close

"CI is defined as code; the locally executable part - migration integrity - was run and its failure
mode was demonstrated. GitHub-only steps await a remote."
