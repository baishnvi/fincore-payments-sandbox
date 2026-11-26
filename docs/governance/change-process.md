# Change process

This document is the policy for every change to FinCore, including assessments, migrations and
infrastructure. It is deliberately short enough to follow during a review.

## Local no-git exception (read this first)

The project is being assembled locally **without a git repository and without a remote**, by
explicit request. Therefore:

- There is no local commit history, no branch, no pull request and no remote to push to.
- The PR template, CODEOWNERS, issue templates and workflows in `.github/` are **policy and
  automation artifacts** for the day this project is connected to a remote. They are not evidence
  of past commits or CI runs.
- Evidence files describe what was created, not commits that were made. `TEST-REPORT.txt` files
  contain commands that were actually run locally, or an explicit note that a command was not run
  in this environment.
- No assessment 10 claim of "branches protected / reviews completed" is made. The controls are
  defined, not yet enforced by a server.

When a remote is connected, enable branch protection on `main`, require the `ci` status check,
require CODEOWNERS review and dismiss stale approvals.

## Branch naming

```
feat/<assessment-or-topic>-<short-description>   feat/09-compose-stack
fix/<topic>-<short-description>                  fix/refresh-replay-lock
docs/<assessment>-<topic>                        docs/14-runbooks
chore/<topic>                                    chore/pin-images
```

Keep branches short-lived (one assessment or one bug). Do not commit `.env`, backup dumps,
`node_modules`, virtualenvs or generated build output.

## Commits (Conventional Commits)

```
feat(ledger): add compression reversal rule
fix(api): revoke refresh-token family on replay
docs(09): document container health checks
chore(ci): pin pnpm to the packageManager version
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `ci`. Breaking changes use
`feat!:` or a `BREAKING CHANGE:` footer. One logical change per commit; explain **why** in the body
when the change is not obvious.

## Pull request checklist

1. Summary names the assessment and the behaviour that changed.
2. Scope matches CODEOWNERS: at least one required reviewer per touched path.
3. `make check` (lint + typecheck + tests) passes; Python tests run when analytics changed.
4. `bash scripts/check-migrations.sh` passes after `pnpm db:migrate` if SQL changed.
5. `docker compose -f docker-compose.yml config --quiet` passes if infrastructure changed.
6. No secrets, tokens, real provider references or `.env` files in the diff.
7. Rollback section explains how to undo the change safely.
8. Runbook and CHANGELOG updated when operations or recovery behaviour changed.

## Required reviewers

| Path                                  | Reviewer group (placeholder until a remote exists) |
| ------------------------------------- | -------------------------------------------------- |
| `db/`, ledger logic                   | `@fincore/ledger`                                  |
| `services/api/`, `packages/shared/`   | `@fincore/api`                                     |
| `services/analytics/`                 | `@fincore/analytics`                               |
| `apps/web/`                           | `@fincore/web`                                     |
| `.github/`, Dockerfiles, compose, ops | `@fincore/platform`                                |
| Docs and evidence                     | `@fincore/maintainers`                             |

At least one approving reviewer who did not author the change. Security-sensitive changes (auth,
migrations, deployment, secrets) need two approvals.

## Test gate

Required before merge: `make check`, `pnpm db:migrate`, `bash scripts/check-migrations.sh`,
`bash scripts/smoke.sh` when a stack is running, and the CI workflow corresponding to the change.
A red gate blocks merge; "works on my machine" is not evidence.

## Migration rule

**Never edit a migration that has been applied.** The runner stores
`sha256(file contents)` in `schema_migrations`; `scripts/check-migrations.sh` compares that with
the current file and exits non-zero on a mismatch. To change behaviour:

1. Add the next numbered file, e.g. `db/migrations/0006_new_rule.sql`.
2. Make it additive where possible (`ALTER TABLE ... ADD COLUMN`, new index, new view).
3. Backfill in the same migration if the new column must be non-null.
4. Add a test that tries to break the new rule.
5. Apply with `pnpm db:migrate` and verify with `bash scripts/check-migrations.sh`.

Destructive operations (`DROP`, `TRUNCATE`, type narrowing) need an explicit rollback section in
the PR and a verified backup taken with `scripts/backup.sh` first.

## Rollback strategy

| Change type      | Rollback                                                                     |
| ---------------- | ---------------------------------------------------------------------------- |
| Application code | Redeploy the previous image tag; keep database schema backward-compatible    |
| Schema migration | Add a compensating **new** migration; never restore an old file over history |
| Data correction  | Reversing ledger posting, or `scripts/restore.sh` inside an approved window  |
| Config / compose | Re-apply the previous compose file and `docker compose up -d`                |
| Secrets          | Rotate, do not reuse; revoke affected sessions                               |

Expand-then-contract is mandatory: deploy code that tolerates both schema states before removing
old columns.
