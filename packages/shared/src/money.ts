/**
 * Money in FinCore.
 *
 * Rule: money is never a JavaScript `number`. Floating point cannot represent
 * 0.1 exactly, and a ledger that loses a thousandth of a rupee is a broken
 * ledger. Amounts are held as whole "units" of 1/10,000 (the same scale as the
 * NUMERIC(20,4) columns in PostgreSQL), using BigInt so arithmetic is exact.
 *
 * A Money value always carries its currency, so two amounts of different
 * currencies cannot be added by accident.
 */

/**
 * ISO-4217 style code, always three upper-case letters.
 * Branded so a plain string cannot be passed where a validated code is needed.
 */
declare const currencyBrand: unique symbol;
export type CurrencyCode = string & { readonly [currencyBrand]: 'CurrencyCode' };

/** Number of decimal places the platform keeps for every amount. */
export const MONEY_SCALE = 4;

const UNITS_PER_UNIT = 10n ** BigInt(MONEY_SCALE);
const AMOUNT_PATTERN = /^(-)?(\d{1,16})(?:\.(\d{1,4}))?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export interface Money {
  readonly currency: CurrencyCode;
  /** The amount in 1/10,000 units. 12.5 INR is 125_000n. */
  readonly units: bigint;
}

/**
 * Validates and normalises a currency code.
 * This is the only place a CurrencyCode is created, so every Money value in
 * the system has passed through this check.
 */
export function parseCurrency(raw: string): CurrencyCode {
  const value = raw.trim().toUpperCase();
  if (!CURRENCY_PATTERN.test(value)) {
    throw new MoneyError('INVALID_CURRENCY', `"${raw}" is not a three-letter currency code`);
  }
  return value as CurrencyCode;
}

/**
 * Parses a decimal string such as "10.50" into exact Money.
 * Throws instead of rounding: a caller sending more than 4 decimals has a bug,
 * and silently changing the amount would hide it.
 */
export function money(amount: string, currency: string): Money {
  const match = AMOUNT_PATTERN.exec(amount.trim());
  if (match === null) {
    throw new MoneyError(
      'INVALID_AMOUNT',
      `"${amount}" is not an amount with at most ${String(MONEY_SCALE)} decimal places`,
    );
  }

  const [, sign, whole = '', fraction = ''] = match;
  const units = BigInt(whole) * UNITS_PER_UNIT + BigInt(fraction.padEnd(MONEY_SCALE, '0'));

  return {
    currency: parseCurrency(currency),
    units: sign === '-' ? -units : units,
  };
}

/** Renders Money in canonical form, always with 4 decimal places: "10.5000". */
export function formatMoney(value: Money): string {
  const negative = value.units < 0n;
  const absolute = negative ? -value.units : value.units;
  const whole = absolute / UNITS_PER_UNIT;
  const fraction = absolute % UNITS_PER_UNIT;
  const sign = negative ? '-' : '';
  return `${sign}${whole.toString()}.${fraction.toString().padStart(MONEY_SCALE, '0')}`;
}

/** Adds two amounts of the same currency. */
export function addMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return { currency: left.currency, units: left.units + right.units };
}

/** Subtracts `right` from `left`, keeping the currency of both. */
export function subtractMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return { currency: left.currency, units: left.units - right.units };
}

/** Returns -1, 0 or 1, like a comparator. */
export function compareMoney(left: Money, right: Money): -1 | 0 | 1 {
  assertSameCurrency(left, right);
  if (left.units < right.units) return -1;
  if (left.units > right.units) return 1;
  return 0;
}

/** Sums a non-empty list of same-currency amounts. */
export function sumMoney(values: readonly Money[]): Money {
  const [first, ...rest] = values;
  if (first === undefined) {
    throw new MoneyError('INVALID_AMOUNT', 'Cannot sum an empty list of amounts');
  }
  return rest.reduce(addMoney, first);
}

export function isZero(value: Money): boolean {
  return value.units === 0n;
}

export function isPositive(value: Money): boolean {
  return value.units > 0n;
}

function assertSameCurrency(left: Money, right: Money): void {
  if (left.currency !== right.currency) {
    throw new MoneyError(
      'CURRENCY_MISMATCH',
      `Cannot combine ${left.currency} with ${right.currency}`,
    );
  }
}

/**
 * Money rules have their own error code because they are used by every layer,
 * including pure functions that never touch HTTP or the database.
 */
export type MoneyErrorCode = 'INVALID_AMOUNT' | 'INVALID_CURRENCY' | 'CURRENCY_MISMATCH';

export class MoneyError extends Error {
  public readonly code: MoneyErrorCode;

  public constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
  }
}
