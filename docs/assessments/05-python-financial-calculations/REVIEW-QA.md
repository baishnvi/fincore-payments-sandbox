# Review questions · Assessment 05

**1. Why not use float for money?**
Binary floats cannot represent 0.1 exactly, so `0.1 + 0.2` is `0.30000000000000004`. `Decimal`
represents decimal fractions exactly, which is what currency amounts and rates are. Floats are
rejected at the boundary instead of being converted, so the bug cannot enter silently.

**2. Why reject a value with five decimal places?**
PostgreSQL stores money as `NUMERIC(..., 4)`. Accepting `1.23456` in Python and rounding it later
would make two layers disagree about what the amount is. Rejecting it at the boundary is safer than
rounding.

**3. Why four decimal places rather than two?**
Four matches the database column used for rates and intermediate amounts. Display can still show two;
keeping four internally avoids losing precision in fees and interest before the final rounding.

**4. What rounding mode do you use and why?**
`ROUND_HALF_UP`, the conventional commercial rounding. Python's default for `Decimal` is
`ROUND_HALF_EVEN`, which would round 0.00005 to 0.0000 and surprise an accountant.

**5. What does `localcontext(prec=50)` do?**
It raises Decimal arithmetic precision for one block without changing global state. It matters for
expressions like `(1 + r / 12) ** 120`, where intermediate division would otherwise lose digits.
Only the final conversion to money is rounded.

**6. How do you guarantee an allocation adds up exactly?**
The largest-remainder method floors every share to whole money units, then gives the leftover units
to the recipients with the largest fractional remainder, in a stable order. `sum(parts)` is always
the original total.

**7. Why can the last instalment differ from the others?**
Payment is rounded to four places before the schedule starts. Over many months that creates a small
residue. The final instalment clears the opening balance exactly, so the ending balance is zero.

**8. Does a zero amount pay a minimum fee?**
No. `calculate_fee` returns a zero breakdown before applying the floor. Charging a minimum on a
zero-value transaction would create money from nothing.

**9. Where do exchange rates come from?**
They are supplied by the caller as `ExchangeRate` objects. This package validates and composes them;
it does not fetch or cache them. That keeps the calculation layer pure and testable.

**10. How will Assessment 06 use this package?**
FastAPI will validate HTTP input, call these functions, and return the typed results. The rules stay
here, not in route handlers, so the same calculations can be used by a worker or a test later.

**11. What is not covered yet?**
There is no currency-carrying money object, no ACT/ACT day-count convention, no rate provider and no
HTTP layer. Those are deliberate boundaries, not oversights.

**12. What happens with a very large amount?**
`parse_money` rejects `10000000000000000` and above because the PostgreSQL domain does the same.
Overflow and underflow from `Decimal` are converted to typed errors instead of escaping as raw
`InvalidOperation`. Derived arithmetic runs in a 50-digit `localcontext`, so a valid input never hits
Decimal's default 28-digit limit during fee calculation.
