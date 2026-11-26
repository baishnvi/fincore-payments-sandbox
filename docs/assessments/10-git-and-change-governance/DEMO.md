# Demo script · Assessment 10

## 1. Show that the exception is real

```bash
cd /Users/pankaj/baishnviProject
git status --short
```

Expected: `fatal: not a git repository ...` with exit code 128. Say: "The brief's governance is
written as policy; no history is claimed."

## 2. Read the policy out loud

```bash
sed -n '1,60p' docs/governance/change-process.md
grep -n '^##' docs/governance/change-process.md
```

Point at: branch naming, Conventional Commits, PR checklist, required reviewers, test gate,
migration rule and rollback strategy.

## 3. Show the review gate artifacts

```bash
cat .github/PULL_REQUEST_TEMPLATE.md
cat .github/CODEOWNERS
cat .github/ISSUE_TEMPLATE/bug_report.md
cat .github/ISSUE_TEMPLATE/change_request.md
```

Expected: a PR cannot be merged without the checklist, and every path has an owner group. Explain
that the team names are placeholders until a GitHub remote exists.

## 4. Show that history is immutable at the database layer

```bash
set -a; . ./.env; set +a
bash scripts/check-migrations.sh
```

Expected: `PASS: applied migrations match their files.` followed by a note about pending files. This
is the technical enforcement behind "never edit an applied migration".

## 5. Show the changelog

```bash
sed -n '1,40p' CHANGELOG.md
```

Expected: `Unreleased` for this work, concrete additions for 03-05 and honest placeholders for the
remaining assessments. No dates, hashes or authors are invented.

## 6. Close

"Change governance is defined and technically supported; git-specific enforcement awaits a remote,
which the user deliberately did not create."
