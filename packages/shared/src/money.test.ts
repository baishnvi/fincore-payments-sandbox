import { describe, expect, it } from 'vitest';
import {
  addMoney,
  compareMoney,
  formatMoney,
  isPositive,
  isZero,
  money,
  parseCurrency,
  subtractMoney,
  sumMoney,
} from './money.js';

describe('parseCurrency', () => {
  it('normalises case and trims whitespace', () => {
    expect(parseCurrency(' inr ')).toBe('INR');
  });

  it('rejects anything that is not three letters', () => {
    expect(() => parseCurrency('RUPEES')).toThrowError(/INVALID_CURRENCY|three-letter/);
    expect(() => parseCurrency('I1R')).toThrow();
  });
});

describe('money', () => {
  it('parses whole and fractional amounts exactly', () => {
    expect(money('10', 'INR').units).toBe(100_000n);
    expect(money('10.5', 'INR').units).toBe(105_000n);
    expect(money('10.0001', 'INR').units).toBe(100_001n);
    expect(money('0.0001', 'INR').units).toBe(1n);
  });

  it('keeps negative amounts for computed balances', () => {
    expect(money('-2.5000', 'INR').units).toBe(-25_000n);
  });

  it('rejects more than four decimal places instead of rounding', () => {
    expect(() => money('1.00005', 'INR')).toThrowError(/at most 4 decimal places/);
  });

  it('rejects malformed input and amounts too large for the column', () => {
    expect(() => money('', 'INR')).toThrow();
    expect(() => money('12,00', 'INR')).toThrow();
    expect(() => money('1e3', 'INR')).toThrow();
    expect(() => money('12345678901234567', 'INR')).toThrow();
  });
});

describe('formatMoney', () => {
  it('always renders four decimal places', () => {
    expect(formatMoney(money('10.5', 'INR'))).toBe('10.5000');
    expect(formatMoney(money('0', 'INR'))).toBe('0.0000');
    expect(formatMoney(money('-0.25', 'INR'))).toBe('-0.2500');
  });

  it('round-trips through the parser', () => {
    for (const amount of ['0.0001', '12.3456', '999999999999.9999', '-42.0000']) {
      expect(formatMoney(money(amount, 'INR'))).toBe(
        amount.includes('.') ? amount : `${amount}.0000`,
      );
    }
  });
});

describe('arithmetic', () => {
  it('adds without floating point error', () => {
    expect(formatMoney(addMoney(money('0.1', 'INR'), money('0.2', 'INR')))).toBe('0.3000');
  });

  it('subtracts and compares', () => {
    const wallet = money('5000', 'INR');
    const fee = money('12.5', 'INR');
    expect(formatMoney(subtractMoney(wallet, fee))).toBe('4987.5000');
    expect(compareMoney(wallet, fee)).toBe(1);
    expect(compareMoney(fee, wallet)).toBe(-1);
    expect(compareMoney(wallet, wallet)).toBe(0);
  });

  it('sums a list of the same currency', () => {
    expect(formatMoney(sumMoney([money('1', 'INR'), money('2.5', 'INR')]))).toBe('3.5000');
  });

  it('refuses to combine different currencies', () => {
    expect(() => addMoney(money('1', 'INR'), money('1', 'USD'))).toThrowError(
      /Cannot combine INR with USD/,
    );
    expect(() => sumMoney([])).toThrow();
  });

  it('reports zero and positive values', () => {
    expect(isZero(money('0', 'INR'))).toBe(true);
    expect(isPositive(money('0.0001', 'INR'))).toBe(true);
    expect(isPositive(money('0', 'INR'))).toBe(false);
  });
});
