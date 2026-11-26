# Assessment 01 · Financial customer frontend

**Objective (from the brief).** Build a customer-facing frontend for the FinCore simulated wallet
using Next.js App Router, TypeScript and Tailwind CSS, with exact BigInt-based money, typed API
calls, accessible forms and an honest demo that uses only fictional data.

## What was built

| Area             | Implementation                                                                        |
| ---------------- | ------------------------------------------------------------------------------------- |
| Routing          | App Router overview, login, accounts, transfers, transactions, disputes, risk, health |
| Layout           | `AppShell` + client `NavBar` with `aria-current`, responsive Tailwind v4 styles       |
| Money boundary   | `money()` / `parseCurrency()` / `formatMoney()` only; no JS `number` for amounts      |
| Input validation | `lib/money-input.ts` rejects blanks, negative, non-numeric and over-precise input     |
| Forms            | Transfer and dispute forms with labels, error summary, loading and disabled states    |
| API client       | Typed envelope/errors, generated request ids, no `any`, decimal strings on the wire   |
| Health page      | `Promise.allSettled` over API and analytics `/health` with graceful failures          |
| Demo data        | `data/demo.ts`, clearly labelled fictional Money objects                              |
| Tests            | Vitest + jsdom + Testing Library; network mocked where the client is exercised        |

## Design decisions

1. **Presentation only.** The UI never invents business rules. Authentication challenge, transfer,
   dispute and risk calls are typed HTTP calls; the sample data does not pretend to be a live result.
2. **One money parser.** `validateMoneyInput()` is the only way user text becomes `Money`. It returns
   a discriminated union, so a form cannot accidentally read `canonical` from a failed parse.
3. **Validate unknown JSON explicitly.** `lib/api-parse.ts` checks records, arrays, strings and
   decimal amounts before creating view models. This keeps strict TypeScript honest with no `any`.
4. **Small function bodies.** Page markup is split into view components; each function stays inside
   the repository's 60-line limit and low complexity.
5. **Accessible failures.** Validation and API failures land in `ErrorSummary`, while progress uses
   a polite status region. A failed live refresh keeps the clearly labelled sample on screen.
6. **Idempotency.** Each transfer attempt carries a generated `idempotencyKey`; tests inject a fixed
   value to assert the exact payload.

## Acceptance-criteria mapping

| Criterion                                  | Evidence                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| Next.js App Router + TypeScript + Tailwind | `apps/web/app`, `tsconfig.json`, `app/globals.css` (`@import 'tailwindcss'`) |
| Required pages exist                       | Eight `app/**/page.tsx` files listed in `CHANGED-FILES.md`                   |
| Required components exist                  | Eleven components in `apps/web/components/`                                  |
| Typed client with request id               | `lib/api-client.ts`, `lib/api-errors.ts`, `lib/api-parse.ts`                 |
| Money is never a JS number                 | `data/demo.ts`, `lib/money-input.ts`, all forms and tests                    |
| Accessibility and UX states                | Labels, `aria-live` summary, loading regions, disabled buttons, empty states |
| Automated tests                            | `TEST-REPORT.txt`; command run locally after install                         |
| Fictional data only                        | `data/demo.ts` plus sample badges on every screen that uses it               |

## API response shape assumptions

These are the contracts implemented by the Express routes; the client parses and validates every
response instead of trusting it.

| Call                | Request / response assumption                                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Envelope            | Success `{ "data": T, "requestId": string }`; error `{ "error": { "code": string, "message": string }, "requestId": string }`                                                     |
| `GET /accounts`     | `data` is an array of `{ id, name?, label?, maskedNumber?, number?, balance: string, currency: string, status? }`                                                                 |
| `POST /transfers`   | Body `{ fromAccountId, toAccountId, amount: string, currency: string, idempotencyKey }`; data `{ id, fromAccountId, toAccountId, amount: string, currency, status?, createdAt? }` |
| `GET /transactions` | `data` is an array of `{ id, reference?, amount: string, currency, direction? / type?, status?, createdAt?, counterparty? }`                                                      |
| `POST /disputes`    | Body `{ transactionId, reason, details }`; data `{ id, transactionId, status?, createdAt? }`                                                                                      |
| `GET /risk/score`   | Query `customerId`; returns the latest persisted decision as `{ customerId, score: number, band, evaluatedAt, reasons }`. Score is a rating, not money.                           |
| `POST /auth/login`  | Body `{ email, password }`; data `{ challengeId, expiresAt? }`. Only the challenge is shown.                                                                                      |
| `GET /health`       | Raw `{ status: string, detail? }` on both base URLs, not enveloped.                                                                                                               |

Money fields are always decimal strings such as `10.5000`; the client converts them to `Money` with
`@fincore/shared`. Optional fields have safe display fallbacks, so a stricter API response still
renders.

## Limitations (honest list)

- The routes above are typed but most do not exist in the API yet; tests mock `fetch`, and the live
  buttons show an error summary when services are absent.
- Login only starts the challenge. MFA verification, token storage and step-up are not in scope.
- The sample account and transaction ids are invented, so a real API will reject transfer/dispute
  submissions made from the demo data.
- Risk scores and reasons are sample values until the FastAPI analytics service is wired.
- No Playwright end-to-end run is included; this assessment covers component and client unit tests.
- Root configuration files, the lockfile and API/Python files were intentionally left untouched.
