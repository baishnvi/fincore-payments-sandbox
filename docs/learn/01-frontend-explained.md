# 01 · Frontend explained

Assessment 01 adds the customer-facing Next.js application in `apps/web`. It is deliberately a thin
presentation layer: business rules stay in the API and PostgreSQL, and money rules stay in
`@fincore/shared`.

## Shape of the app

```
app/layout.tsx ── AppShell ── NavBar (client, usePathname)
      │
      ├── app/page.tsx              overview + fictional snapshot
      ├── app/accounts/page.tsx     AccountList, optional live refresh
      ├── app/transfers/page.tsx    TransferForm -> POST /transfers
      ├── app/transactions/page.tsx TransactionList, optional live refresh
      ├── app/disputes/page.tsx     DisputeForm -> POST /disputes
      ├── app/risk/page.tsx         RiskPanel -> GET /risk/score
      ├── app/login/page.tsx        POST /auth/login (challenge start only)
      └── app/api-health/page.tsx   /health on API and analytics services
```

Components under `components/` are small and presentational where possible. Only components that
own state or browser hooks are marked `'use client'`: `NavBar`, `MoneyInput`, `TransferForm`,
`DisputeForm` and the interactive pages.

## Money never becomes a number

The UI follows one rule without exceptions:

1. The user types a **string**.
2. `lib/money-input.ts` calls `parseCurrency()` and `money()` from `@fincore/shared`.
3. The result is a `Money` object with a BigInt `units` field and a branded currency.
4. `formatMoney()` renders it; `canonical` is the decimal string sent to the API.

There is no `Number()`, `parseFloat()` or numeric literal for an amount anywhere in the app or its
tests. Over-precise input such as `1.23456` is rejected rather than rounded, matching the database
`NUMERIC(20,4)` rule. The transfer payload uses `amount: '10.5000'`, not `10.5`.

## The typed client

`lib/api-client.ts` assumes a consistent envelope:

```json
{ "data": { "...": "..." }, "requestId": "req-..." }
```

and typed errors:

```json
{ "error": { "code": "...", "message": "..." }, "requestId": "req-..." }
```

Every call generates a request id (`x-request-id`) and returns `ApiResponse<T>` with the server's
request id when present. `lib/api-parse.ts` validates unknown JSON field by field, so no `any` or
unchecked cast enters the UI. Api response assumptions are listed in the Assessment 01 evidence
folder.

Base URLs come from `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:4100`) and
`NEXT_PUBLIC_ANALYTICS_BASE_URL` (default `http://127.0.0.1:8100`). They are public configuration,
not secrets.

## Accessibility and failure states

- Every field has a visible `<label>` and a focus-visible outline.
- `ErrorSummary` uses `role="alert"`, `aria-live="assertive"` and `aria-atomic="true"`.
- `LoadingState` uses `role="status"` and `aria-live="polite"`.
- Submit buttons disable while a request is in flight; forms use `noValidate` so the shared money
  rule, not browser float coercion, decides what is valid.
- Empty states exist for accounts, transactions and risk reasons.
- Health failures are collected with `Promise.allSettled`, so one unavailable service does not hide
  the other result.

## Tests

Vitest runs in jsdom with `@testing-library/react` and `jest-dom`. `test/setup.ts` adds the custom
matchers and cleans up after each test. The suite covers:

- money input rejection and canonical acceptance;
- the exact transfer payload, including the idempotency key;
- BigInt-derived balance rendering;
- assertive error announcement;
- fetch-mocking for the typed client, including exact decimal strings on the wire.

No database, API or analytics service is required.

## Fictional data

`data/demo.ts` contains invented customers, balances, references and scores, built with `money()`.
Every screen that shows them labels them as a sample. A live refresh replaces the sample only after
a successful typed response; failures keep the labelled sample visible and explain what happened.
