# Practice changes · Assessment 01

Each change below is small, testable and keeps all money rules intact.

## 1. Add a currency selector

Current state: `TransferForm` fixes currency to `INR` and renders a read-only field.

1. Add `const [currency, setCurrency] = useState('INR')` in `apps/web/components/TransferForm.tsx`
   and pass a setter into the view.
2. Replace the read-only `transferCurrency` input with a `<select>` labelled `Currency`, populated
   from a `readonly string[]` prop such as `['INR', 'USD', 'EUR']`.
3. Pass the selected value to `validateMoneyInput(value, currency)` and to `TransferRequest.currency`.
4. Add a test that selects `USD` and asserts the submitted payload contains `currency: 'USD'` and
   that the rendered canonical hint uses `USD`.
5. If accounts have fixed currencies, filter `AccountOption` by currency in `app/transfers/page.tsx`
   using `AccountView.balance.currency`; never compare currencies by string outside `Money`.

## 2. Add a statement page

1. Create `apps/web/app/statements/page.tsx` as a client page, following `app/transactions/page.tsx`.
2. Add `apps/web/components/StatementList.tsx`: group `TransactionView[]` by the date portion of
   `createdAt`, and show opening/closing balances using `sumMoney()` / `subtractMoney()` from
   `@fincore/shared`. Do not add balances with `+`.
3. Add a typed `listStatement(customerId, from, to)` method in `lib/api-client.ts` and a parser in
   `lib/api-parse.ts`. Keep the envelope and decimal-string contract.
4. Add a link in `components/NavBar.tsx` and a card in `app/page.tsx`.
5. Add a component test that two entries of `10.5000` and `4.2500` render a total of `14.7500` via
   `sumMoney()`. Until the API route exists, use the labelled values from `data/demo.ts`.

## 3. Change the validation rule

Example: reject transfers over `100000.0000` while still allowing four decimals.

1. Add a new code such as `'TOO_LARGE'` to `MoneyInputErrorCode` in `lib/money-input.ts`.
2. Compare BigInt units, not parsed numbers: `value.units > money('100000.0000', 'INR').units`.
   Keep the comparison currency-aware by using the validated `currency`.
3. Return a clear message such as `Transfers are limited to 100000.0000 INR in this demo.`
4. Add cases to `lib/money-input.test.ts` for the boundary (`100000.0000` accepted,
   `100000.0001` rejected) and to `components/MoneyInput.test.tsx` for the visible message.
5. Confirm `TransferForm` still sends `canonical`, so the API receives exactly what the user saw.

## 4. Make live data the default when the API is available

1. In `app/accounts/page.tsx` and `app/transactions/page.tsx`, move the existing `refresh()` call
   into `useEffect` with a mounted flag.
2. Keep the labelled sample as the initial state, so a rejected request still renders something.
3. Set the badge to "Live API response" only after a successful parse, as the pages already do on
   button click.
4. Add a test that a mocked fetch failure leaves the sample visible and populates `ErrorSummary`.
