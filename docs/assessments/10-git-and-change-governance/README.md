# Assessment 10 · Git and change governance

**Objective (from the brief).** Define how changes are proposed, reviewed, tested, merged and
reversed, with branch naming, commit conventions, protected paths and traceable evidence.

## What was built

| Artifact                                   | Purpose                                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `docs/governance/change-process.md`        | Branch names, Conventional Commits, PR checklist, reviewers, test gate, migration and rollback rules |
| `.github/PULL_REQUEST_TEMPLATE.md`         | Required summary, gate checklist and rollback description                                            |
| `.github/CODEOWNERS`                       | Placeholder reviewer groups per path, including migrations and operations                            |
| `.github/ISSUE_TEMPLATE/bug_report.md`     | Structured bug reports with impact and sanitised evidence                                            |
| `.github/ISSUE_TEMPLATE/change_request.md` | Change proposals that name the migration, test and rollback                                          |
| `CHANGELOG.md`                             | `Unreleased` plus entries for assessments 03-05, with no invented dates or hashes                    |

## Explicit honesty about the local exception

There is **no git repository and no remote** in this project, by request. Verified locally:

```
$ git status --short
fatal: not a git repository (or any of the parent directories): .git
exit status: 128
```

Therefore:

- No branch, commit, tag, PR, review approval or protected-branch setting exists locally.
- The `.github/` files are **policy templates** for the future remote, not evidence of history.
- No author, date or commit hash is fabricated in `CHANGELOG.md` or in assessment evidence.
- When a remote is connected, the first governance action is to protect `main`, require `ci`,
  require CODEOWNERS review and enable single-use tokens.

## Design decisions

- **Policy lives in the repository.** A reviewer can read the rules next to the code they change,
  instead of relying on tribal knowledge.
- **Two approvals for sensitive paths.** Auth, migrations, deployment and secret handling change
  the risk profile of a financial system, so they need a second set of eyes.
- **Migration history is immutable.** The runner's SHA-256 check in `schema_migrations` and
  `scripts/check-migrations.sh` make "edit an applied file" fail loudly.
- **Rollback is part of the PR.** Every change states how it is reversed; schema rollback is a new
  compensating migration, not a rewritten file.
- **Changelog is human-readable.** Assessment numbers, not invented release dates, because no
  history exists to date the entries.

## Acceptance-criteria mapping

| Criterion                               | Evidence                                                               |
| --------------------------------------- | ---------------------------------------------------------------------- |
| Documented branch and commit convention | `docs/governance/change-process.md`                                    |
| Review ownership defined                | `.github/CODEOWNERS`, PR template                                      |
| Test gate defined                       | PR checklist and `ci.yml` (Assessment 11)                              |
| Migration history rule                  | `change-process.md` plus `scripts/check-migrations.sh` (Assessment 11) |
| Rollback strategy documented            | `change-process.md` and `docs/runbooks/*` (Assessment 14)              |
| Honest evidence                         | `TEST-REPORT.txt` contains the real "not a git repository" output      |

## Known limitations

- No git history, remote, branch protection or review approval can be demonstrated.
- CODEOWNERS uses placeholder teams; they must be mapped to real users/teams when the remote exists.
- No GitHub status checks have run because the workflows have not been connected to a repository.
