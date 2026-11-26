# Demo script · Assessment 05

```bash
cd /Users/pankaj/baishnviProject
make python-install
make test-python
```

Expected: 81 tests pass in under a second.

## 1. Show the float problem, then the Decimal answer

```bash
cd services/analytics
.venv/bin/python - <<'PY'
from decimal import Decimal
print("float:  ", 0.1 + 0.2)
print("decimal:", Decimal("0.1") + Decimal("0.2"))
PY
```

Say: "The first line is 0.30000000000000004. A wallet must never show that, so floats are rejected
at the boundary."

## 2. Fee with a floor and a cap

```bash
.venv/bin/python - <<'PY'
from decimal import Decimal
from fincore_calc import FeeRule, calculate_fee

rule = FeeRule(percentage=Decimal("0.029"), minimum=Decimal("0.10"), maximum=Decimal("5.00"))
for amount in ("1.00", "10.00", "1000.00", "0"):
    result = calculate_fee(Decimal(amount), rule)
    print(amount, "fee", result.applied_fee, "net", result.net)
PY
```

Expected: `0.1000`, `0.2900`, `5.0000`, `0.0000`. The zero amount does not attract the minimum fee.

## 3. Split an amount without losing a fraction

```bash
.venv/bin/python - <<'PY'
from decimal import Decimal
from fincore_calc import allocate_by_percentages

parts = allocate_by_percentages(Decimal("100.00"), [Decimal("0.5"), Decimal("0.3"), Decimal("0.2")])
print(parts, "sum =", sum(parts, Decimal(0)))
PY
```

Then try `allocate(Decimal("0.01"), [Decimal(1)] * 3)`: `(0.0034, 0.0033, 0.0033)`. One unit goes to
the largest remainder, so the sum is exactly `0.0100`.

## 4. Loan schedule that ends at zero

```bash
.venv/bin/python - <<'PY'
from decimal import Decimal
from fincore_calc import amortize

result = amortize(Decimal("1200.00"), Decimal("0.12"), 12)
print("payment", result.payment, "interest", result.total_interest, "paid", result.total_paid)
for item in (result.installments[0], result.installments[-1]):
    print(item.number, item.payment, item.principal, item.interest, item.balance)
PY
```

Point out that the last balance is exactly `0.0000` and `total_paid == principal + total_interest`.

## 5. Reconciliation

```bash
.venv/bin/python - <<'PY'
from decimal import Decimal
from fincore_calc import reconcile

print(reconcile(Decimal("100.0000"), Decimal("100.0001")))
print(reconcile(Decimal("100.0000"), Decimal("100.0002")))
PY
```

The first is within the default tolerance of one unit; the second is not.

## 6. Prove a rule with a test

Add a test that passes a float to `parse_money`, watch it raise `InvalidMoneyError`, and then run:

```bash
make test-python
```

## 7. One-sentence summary to close

"Python does the arithmetic with Decimal at the same four-place precision as PostgreSQL, rejects
floats and over-precise input at the boundary, and distributes rounding residue explicitly so
splits and schedules always add up."
