# Demo script · Assessment 01

All people, balances and references shown below are fictional.

## 1. Install and start the frontend

From the repository root after the workspace install has completed:

```bash
pnpm --filter @fincore/web dev
```

Open <http://localhost:3100>. Optional environment variables (both have safe defaults):

```bash
export NEXT_PUBLIC_API_BASE_URL=http://localhost:4100
export NEXT_PUBLIC_ANALYTICS_BASE_URL=http://127.0.0.1:8100
```

They are public URLs, not secrets. The app works without either service running.

## 2. What the reviewer should see

| Route           | Check                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `/`             | Hero explains exact money; sample accounts carry a visible "Sample data" badge.                                                 |
| `/accounts`     | Balances appear as `INR 1250.5000` from BigInt units. "Refresh from API" fails gracefully if the API is down.                   |
| `/transfers`    | Select two sample accounts, enter `10.5000`, submit. The request payload uses `amount: "10.5000"` and an idempotency key.       |
| `/transfers`    | Enter `1.23456` or `-2.0000`: an inline error appears and submission is blocked.                                                |
| `/transactions` | Credits/debits and status badges render from fictional sample values.                                                           |
| `/disputes`     | Choose a sample transaction, a reason and at least 10 characters of details.                                                    |
| `/risk`         | A sample score of `18/100` is shown with a "Fictional sample" badge; "Check risk score" calls the typed endpoint.               |
| `/login`        | Empty fields show an assertive summary. A real API would return a challenge id, which is displayed without storing credentials. |
| `/api-health`   | Each configured service gets its own result; offline services appear in the error summary and the other service still renders.  |

Keyboard check: tab through any form. Focus has a visible outline, every input has a label, and the
error summary announces with `role="alert"`.

## 3. Money rule demonstration

In `/transfers`, type `10.5` and observe the helper text `Exact amount: 10.5000 INR`. Type
`10.50000` and observe rejection. The conversion uses `money()` from `@fincore/shared`; the browser
never calls `Number()` on an amount.

## 4. Verification commands

```bash
pnpm --filter @fincore/web test
pnpm --filter @fincore/web typecheck
pnpm --filter @fincore/web build
```

The captured output of the first command belongs in `TEST-REPORT.txt`. The test suite mocks network
calls, so no API, database or analytics service is required. `pnpm --filter @fincore/web build`
verifies that the App Router pages compile with Tailwind v4 and transpiled shared TypeScript source.

## 5. Honest expectation when the API is absent

The demo account ids are invented. A live API that does exist should reject them; that is correct
behaviour and the response message is shown in the error summary. The labelled sample remains the
source of visible balances until a successful typed response replaces it.
