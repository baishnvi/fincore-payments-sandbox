# 05 · Decimal calculations explained

## 1. The problem in one line

```python
>>> 0.1 + 0.2
0.30000000000000004
>>> from decimal import Decimal
>>> Decimal("0.1") + Decimal("0.2")
Decimal('0.3')
```

A float stores an approximation. A `Decimal` built from a **string** stores exactly what was written.
`Decimal(0.1)` would store the binary approximation, which is why the package rejects floats rather
than converting them.

## 2. The precision contract

FinCore's database uses `NUMERIC(p, 4)`. Python uses four places too:

```python
MONEY_QUANT = Decimal("0.0001")
```

`parse_money("1.23456")` raises `PrecisionError` instead of rounding. `parse_money` also rejects
`10000000000000000` and above, matching the database domain, and converts Decimal overflow into a
typed error. `round_money(...)` exists for _derived_ values such as fees and interest, where rounding
is expected and must be controlled.

## 3. Rounding once

Consider a 2.9% fee on 10.00:

```
10.00 × 0.029 = 0.290     exact Decimal arithmetic
round(0.290)  = 0.2900    one rounding at the end
```

The intermediate multiplication is done at 50 digits of precision in a `localcontext()` block.
Rounding after every step would introduce small errors that accumulate across a schedule of a
hundred instalments.

Python's default rounding is `ROUND_HALF_EVEN`, which rounds 0.00005 down to 0.0000. Financial
systems conventionally use `ROUND_HALF_UP`, so it is set explicitly.

## 4. Where residue goes

Three people split 0.01 equally. Four-place units give 100 units, which cannot be divided by three
without a remainder. Flooring gives 33 + 33 + 33 = 99 units; one unit remains.

`allocate()` gives that unit to the largest fractional remainder and breaks ties by position:

```
0.0034 + 0.0033 + 0.0033 = 0.0100
```

The same idea appears in the loan schedule. The regular payment is rounded, so the final instalment
clears the exact remaining balance instead of leaving a fraction of a unit unpaid.

## 5. How the modules fit together

```
caller (later: FastAPI route, worker)
   │  strings / Decimal only
   ▼
rates.py / money.py        validation at the boundary
   ▼
fees · interest · amortization · conversion · allocation
   │  localcontext(prec=50), ROUND_HALF_UP at the end
   ▼
typed Decimal results      no global state, no I/O
   ▼
reconciliation.py          compare against a provider within tolerance
```

## 6. What the tests prove

- 19 tests on parsing and rounding: floats, booleans, garbage, non-finite values, five places and
  the database's upper amount bound.
- Known-value tests: 2.9% of 10.00 is 0.2900; a year of 5% on 1000 is 50.0000; 1000 INR at 0.012
  USD per INR is 12.0000 USD.
- Invariant tests: an amortization schedule ends at zero and its payments add up to principal plus
  interest; an allocation's parts add up to its total.
- Boundary tests: tolerance is inclusive; the fee cap applies to large amounts; a zero amount has no
  fee even when a minimum is configured.

## 7. What is deliberately absent

No currency-carrying money object, no HTTP layer, no rate provider, no clock. Those belong to later
assessments. Keeping this package pure is what makes all 81 tests deterministic and fast.
