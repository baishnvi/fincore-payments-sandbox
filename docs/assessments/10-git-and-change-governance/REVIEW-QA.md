# Review questions · Assessment 10

**1. Why is there no git history?**
The user explicitly asked that no repository be created. All git-specific artifacts are policy and
templates for a future remote; no evidence of commits is claimed.

**2. What is the branch naming convention?**
`feat/`, `fix/`, `docs/` or `chore/` followed by a short topic and description, e.g.
`feat/09-compose-stack`.

**3. What commit style is required?**
Conventional Commits: `feat(ledger): ...`, `fix(api): ...`, `docs(09): ...`. Breaking changes carry
`!` or a `BREAKING CHANGE:` footer.

**4. Who reviews a migration?**
`@fincore/ledger` plus a second approver, because migrations are in the sensitive path list.

**5. What is the test gate?**
`make check`, migration checksum verification, compose config validation when infrastructure
changed, smoke checks when a stack is running, plus the matching CI workflow.

**6. What is the rule for changing an applied migration?**
Never edit it. Add the next numbered file. The checksum in `schema_migrations` is compared by
`scripts/check-migrations.sh` and a mismatch exits non-zero.

**7. How do you roll back a bad schema change?**
With a compensating new migration. Expand-then-contract keeps code compatible with both states.
Never restore an old migration file over history.

**8. What does `CHANGELOG.md` describe now?**
It records all fifteen delivered assessments in one `[Unreleased]` section plus the earlier
assessment milestones. Dates and commit links are omitted because no git history exists.

**9. What does CODEOWNERS protect today?**
Nothing, until a remote is connected. It documents intended ownership now and becomes enforceable
when branch protection is enabled.

**10. Are the issue templates used?**
They are intake formats for the future remote. Locally the same information should be captured in
assessment evidence files.

**11. What would you enable first after connecting a remote?**
Protected `main`, required `ci` status check, CODEOWNERS review, dismissal of stale approvals, and
signed commits if the organisation requires them.

**12. What is the single most important governance rule for money code?**
Append-only history: ledger rows, audit rows and applied migrations are never edited; corrections
are new records.
