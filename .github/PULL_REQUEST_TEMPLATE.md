## Summary

What changed and why? Link the assessment number (for example "Assessment 09").

## Type of change

- [ ] Feature / assessment implementation
- [ ] Bug fix
- [ ] Documentation / evidence
- [ ] Infrastructure / CI

## Gate checklist

- [ ] `make check` passes locally (lint, typecheck, tests)
- [ ] New database rules are a **new numbered migration**; no applied migration was edited
- [ ] `bash scripts/check-migrations.sh` passes after migrate
- [ ] No secret, `.env`, token or real provider credential is included
- [ ] Health endpoints and `bash scripts/smoke.sh` still work where applicable
- [ ] Runbook / CHANGELOG updated if deployment or recovery behaviour changed

## Rollback

Describe the reversal: new migration for schema changes, image tag for deploy changes, or
`scripts/restore.sh` command for data changes.

## Reviewers

At least one CODEOWNER for every touched path. See `docs/governance/change-process.md`.
