import { formatMoney, isPositive, money, parseCurrency } from '@fincore/shared';
import type { CurrencyCode, Money } from '@fincore/shared';
import { AppError } from './errors.js';

/**
 * Boundary between BigInt money in application code and NUMERIC(20,4) in
 * PostgreSQL. node-postgres returns NUMERIC as a string, so no JavaScript
 * floating-point number is ever involved in a money value.
 */

export function toDbAmount(value: Money): string {
  return formatMoney(value);
}

export function fromDbAmount(raw: string, currency: string): Money {
  try {
    return money(raw, parseCurrency(currency));
  } catch {
    // A row that violates the domain would already have been rejected by the
    // database. This is defence in depth, not a validation path for callers.
    throw new AppError('INTERNAL_ERROR', 'Database returned an invalid money amount', 500);
  }
}

export function parseMoneyInput(raw: string, currency: string): Money {
  let parsed: Money;
  try {
    parsed = money(raw, currency);
  } catch {
    throw AppError.validation('Amount must be a decimal string with at most four places', {
      field: 'amount',
      value: raw,
    });
  }

  if (!isPositive(parsed)) {
    throw AppError.validation('Amount must be greater than zero', { field: 'amount' });
  }
  return parsed;
}

export function parseCurrencyInput(raw: string): CurrencyCode {
  try {
    return parseCurrency(raw);
  } catch {
    throw AppError.validation('Currency must be a three-letter uppercase code', {
      field: 'currency',
      value: raw,
    });
  }
}
