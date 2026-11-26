# Review Q&A · Assessment 01

## Why is money a string at the HTTP boundary and BigInt in the UI?

PostgreSQL stores `NUMERIC(20,4)`; JavaScript `number` cannot represent those values exactly.
`@fincore/shared` defines `Money` as `{ units: bigint, currency }`. The API sends decimal strings,
`lib/api-parse.ts` turns them into `Money`, and `formatMoney()` renders them. Sending a string avoids
JSON precision loss on the way out.

## Where is money parsed from user input?

Only in `lib/money-input.ts`. `validateMoneyInput()` calls `parseCurrency()` and `money()`, rejects
non-positive values, and returns a discriminated union: success carries `value`, `currency` and the
canonical `amount` string; failure carries a code and a user-facing message. `MoneyInput` displays
the message and passes the result to its parent, so `TransferForm` never re-parses text.

## How do you prevent over-precision?

`money()` from the shared package rejects more than four decimal places instead of rounding.
`1.23456` fails; `10.5000` succeeds and is displayed canonically. The same rule is enforced by the
database migration and the Python calculation package.

## What does the typed client guarantee?

`lib/api-client.ts` exposes `listAccounts`, `createTransfer`, `listTransactions`, `createDispute`,
`getRiskScore`, `startLogin` and the two health calls. It returns `ApiResponse<T>`, attaches
`x-request-id`, classifies failures as `ApiClientError`, and uses `lib/api-parse.ts` to validate
unknown JSON. There is no `any` and no unchecked cast to a response interface.

## Why is there a separate `api-parse.ts`?

TypeScript interfaces disappear at runtime. A strict client still has to check that a field named
`balance` is actually a string. Small readers (`readString`, `readArray`, `readMoney`) keep that
checking explicit and reusable without making any single function complex.

## How are accessibility requirements met?

Every field has a visible label, focus-visible styling is global, errors use `role="alert"` with
`aria-live="assertive"`, loading uses `role="status"` with `aria-live="polite"`, and the nav marks
the active page with `aria-current="page"`. Buttons disable while submitting and empty states are
text, not blank boxes.

## Why are demo values shown at all?

So the UI can be reviewed without a running API. They are invented in `data/demo.ts`, carry labels
such as "Fictional sample", and are replaced only by a successful typed response. No real customer,
credential or balance is implied.

## Why does the health page not fail completely when one service is offline?

It uses `Promise.allSettled`. Each result is mapped independently: a success becomes a status card
and a rejection becomes an error-summary line. This is the graceful error state required by the
brief.

## Why does Next need `transpilePackages`?

`@fincore/shared` exports TypeScript source directly from `src/index.ts`. Next 15 does not compile
dependencies from outside the app by default; `next.config.ts` includes it in the build.

## What is tested and what is mocked?

Vitest with jsdom covers money validation, inline field errors, the exact transfer payload, BigInt
balance rendering, assertive error announcements and fetch-mocked API client parsing. No live
network, database or API is needed. The tests do not claim that the future API routes exist.

## What is deliberately missing?

MFA verification and token storage, statement PDFs, real provider integrations, Playwright flows,
and any production authentication/session handling. Login starts a challenge only, and risk is a
simple score view.
