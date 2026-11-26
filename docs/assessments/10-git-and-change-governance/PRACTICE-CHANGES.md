# Practice changes · Assessment 10

## Exercise 1 · Add a destructive-change gate to the PR template

**Ask:** "Make a DROP migration impossible to merge accidentally."

**Where:** `.github/PULL_REQUEST_TEMPLATE.md`, add:

```
- [ ] Any DROP/TRUNCATE is justified in the summary, has a verified backup link and
      a compensating migration prepared
```

**Prove it:** read the template back; no test needed because this is policy. Explain that the
technical gate is `scripts/check-migrations.sh` plus the backup runbook.

## Exercise 2 · Add a new path owner

**Ask:** "The new deploy directory needs an owner."

**Where:** `.github/CODEOWNERS`, add `/deploy/ @fincore/platform` (already present in this build;
practise editing it to a real team name).

**Prove it:** when a remote exists, open a test PR touching `deploy/` and verify the requested
reviewer appears.

## Exercise 3 · Document a branch protection checklist

**Ask:** "What must be configured on GitHub?"

**Where:** new section in `docs/governance/change-process.md` listing: protect `main`, require PR,
require 1 CODEOWNER + 2 for sensitive paths, require `ci`, require branches up to date, block force
pushes and deletions.

**Prove it:** review the section against the repo settings once a remote exists. Do not claim it is
already enabled.

## If asked to actually create a repository

Do not do it silently. State the user's explicit exception, ask for confirmation, and only then
initialise git and capture real history. Until that confirmation, all answers must remain honest
about the absence of history.
