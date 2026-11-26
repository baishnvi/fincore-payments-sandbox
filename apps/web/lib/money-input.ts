import { MoneyError, formatMoney, money, parseCurrency } from '@fincore/shared';
import type { CurrencyCode, Money } from '@fincore/shared';

export type MoneyInputErrorCode =
  'EMPTY' | 'INVALID_AMOUNT' | 'INVALID_CURRENCY' | 'NOT_POSITIVE' | 'UNEXPECTED';

export interface MoneyInputSuccess {
  readonly ok: true;
  readonly value: Money;
  readonly currency: CurrencyCode;
  /** Canonical string ready to send to the API: "10.5000". */
  readonly canonical: string;
}

export interface MoneyInputFailure {
  readonly ok: false;
  readonly code: MoneyInputErrorCode;
  readonly error: string;
}

export type MoneyInputResult = MoneyInputSuccess | MoneyInputFailure;

/**
 * The only money parser in the UI. It uses the shared BigInt implementation,
 * rejects over-precision instead of rounding, and never calls Number().
 */
export function validateMoneyInput(raw: string, rawCurrency: string): MoneyInputResult {
  const amount = raw.trim();
  if (amount === '') return failure('EMPTY', 'Enter an amount.');

  try {
    const currency = parseCurrency(rawCurrency);
    const value = money(amount, currency);
    if (value.units <= 0n) return failure('NOT_POSITIVE', 'Amount must be greater than zero.');

    return { ok: true, value, currency, canonical: formatMoney(value) };
  } catch (error: unknown) {
    return failure(codeFromError(error), messageFromError(error));
  }
}

function failure(code: MoneyInputErrorCode, error: string): MoneyInputFailure {
  return { ok: false, code, error };
}

function codeFromError(error: unknown): MoneyInputErrorCode {
  if (!(error instanceof MoneyError)) return 'UNEXPECTED';
  return error.code === 'INVALID_CURRENCY' ? 'INVALID_CURRENCY' : 'INVALID_AMOUNT';
}

function messageFromError(error: unknown): string {
  if (error instanceof MoneyError && error.code === 'INVALID_CURRENCY') {
    return 'Select a valid three-letter currency.';
  }
  return 'Use digits with at most four decimal places, for example 10.5000.';
}
