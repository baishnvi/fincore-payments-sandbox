# Files added or changed by Assessment 01

No existing tracked file was edited. Root `README.md`, `Makefile`, `package.json`,
`pnpm-workspace.yaml`, `pnpm-lock.yaml`, `docs/assessments/README.md`,
`docs/learn/07-review-prep.md` and all API/Python files were intentionally left untouched.

## New application: `apps/web/` (41 files)

| File                                        | Purpose                                               |
| ------------------------------------------- | ----------------------------------------------------- |
| `apps/web/package.json`                     | `@fincore/web` scripts and dependencies               |
| `apps/web/tsconfig.json`                    | Strict TS with Next.js bundler settings               |
| `apps/web/next-env.d.ts`                    | Next.js generated type references                     |
| `apps/web/next.config.ts`                   | Transpiles the TypeScript source of `@fincore/shared` |
| `apps/web/postcss.config.mjs`               | Tailwind v4 PostCSS plugin                            |
| `apps/web/vitest.config.ts`                 | jsdom, setup file and automatic JSX transform         |
| `apps/web/test/setup.ts`                    | jest-dom matchers and cleanup                         |
| `apps/web/app/globals.css`                  | Tailwind v4 import and base focus styles              |
| `apps/web/app/layout.tsx`                   | Root layout, metadata and `AppShell`                  |
| `apps/web/app/page.tsx`                     | Overview and fictional demo snapshot                  |
| `apps/web/app/login/page.tsx`               | Challenge-start form                                  |
| `apps/web/app/accounts/page.tsx`            | Account list with optional live refresh               |
| `apps/web/app/transfers/page.tsx`           | Transfer form wired to the typed client               |
| `apps/web/app/transactions/page.tsx`        | Transaction list with optional live refresh           |
| `apps/web/app/disputes/page.tsx`            | Dispute form wired to the typed client                |
| `apps/web/app/risk/page.tsx`                | Risk score view with optional live check              |
| `apps/web/app/api-health/page.tsx`          | API + analytics health with graceful failures         |
| `apps/web/components/AppShell.tsx`          | Header, footer and page frame                         |
| `apps/web/components/NavBar.tsx`            | Responsive navigation with `aria-current`             |
| `apps/web/components/MoneyInput.tsx`        | Text money input with inline validation               |
| `apps/web/components/AccountList.tsx`       | BigInt-derived balances and empty state               |
| `apps/web/components/TransferForm.tsx`      | Exact transfer payload and idempotency key            |
| `apps/web/components/TransactionList.tsx`   | Formatted credits, debits and statuses                |
| `apps/web/components/DisputeForm.tsx`       | Dispute submission form                               |
| `apps/web/components/RiskPanel.tsx`         | Score meter, band and reasons                         |
| `apps/web/components/StatusBadge.tsx`       | Reusable status tone badge                            |
| `apps/web/components/ErrorSummary.tsx`      | Assertive `aria-live` error list                      |
| `apps/web/components/LoadingState.tsx`      | Polite loading region                                 |
| `apps/web/lib/api-client.ts`                | Typed fetch wrapper and endpoint methods              |
| `apps/web/lib/api-contracts.ts`             | Response and request interfaces                       |
| `apps/web/lib/api-errors.ts`                | Typed HTTP error                                      |
| `apps/web/lib/api-parse.ts`                 | Explicit parsing of unknown JSON                      |
| `apps/web/lib/ids.ts`                       | Request/idempotency id generation                     |
| `apps/web/lib/money-input.ts`               | The only user-string money parser                     |
| `apps/web/data/demo.ts`                     | Clearly fictional Money objects                       |
| `apps/web/lib/money-input.test.ts`          | Money validation tests                                |
| `apps/web/lib/api-client.test.ts`           | Fetch-mocked client tests                             |
| `apps/web/components/MoneyInput.test.tsx`   | Inline validation and callback tests                  |
| `apps/web/components/TransferForm.test.tsx` | Exact payload and validation tests                    |
| `apps/web/components/AccountList.test.tsx`  | BigInt balance rendering test                         |
| `apps/web/components/ErrorSummary.test.tsx` | Error announcement test                               |

## New documentation (7 files)

| File                                                                  | Purpose                                 |
| --------------------------------------------------------------------- | --------------------------------------- |
| `docs/learn/01-frontend-explained.md`                                 | Frontend architecture explanation       |
| `docs/assessments/01-financial-customer-frontend/README.md`           | Objective, decisions, mapping           |
| `docs/assessments/01-financial-customer-frontend/CHANGED-FILES.md`    | This index                              |
| `docs/assessments/01-financial-customer-frontend/DEMO.md`             | Demo commands and what to look for      |
| `docs/assessments/01-financial-customer-frontend/REVIEW-QA.md`        | Review questions and answers            |
| `docs/assessments/01-financial-customer-frontend/PRACTICE-CHANGES.md` | Small extension exercises               |
| `docs/assessments/01-financial-customer-frontend/TEST-REPORT.txt`     | Command placeholder for captured output |
