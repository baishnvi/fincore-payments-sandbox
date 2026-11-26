# Practice changes · Assessment 11

## Exercise 1 · Make pip-audit mandatory

**Ask:** "Fail the build on any Python advisory."

**Where:** `.github/workflows/security.yml`, replace the `if pip install ...` guard with a direct
`pip-audit` command and add a pinned `services/analytics/requirements.txt` (owned by the analytics
agent - request the change rather than editing their files).

**Prove it:** run the workflow on a branch with a deliberately vulnerable pinned version and confirm
the job fails.

## Exercise 2 · Add a second reviewer gate for release

**Ask:** "Only platform owners may trigger image publication."

**Where:** `.github/workflows/release.yml`, add an environment:

```
environment:
  name: production
```

and configure required reviewers on that environment in the GitHub remote.

**Prove it:** a tag push without approval pauses at the environment gate. No local proof is possible.

## Exercise 3 · Scan a migration for destructive SQL

**Ask:** "Block DROP TABLE in a new migration unless reviewed."

**Where:** add a step to `ci.yml`:

```
- name: Flag destructive migrations
  run: |
    if grep -RniE 'drop table|truncate' db/migrations; then
      echo "::warning::Destructive SQL requires two approvals and a verified backup"
    fi
```

**Prove it:** add a temporary migration in a scratch copy, run the step, and confirm the warning.

## If the evaluator asks for a real CI run

Explain the no-remote exception and offer to connect one only with explicit approval. Do not paste
invented green check marks into `TEST-REPORT.txt`.
