import { formatMoney } from '@fincore/shared';
import { describe, expect, it } from 'vitest';
import { validateMoneyInput } from './money-input';

describe('validateMoneyInput', () => {
  it.each(['1.23456', '-1.0000', '', 'abc', '1e3'])('rejects %s', (raw) => {
    const result = validateMoneyInput(raw, 'INR');
    expect(result.ok).toBe(false);
  });

  it('accepts 10.5000 without changing its precision', () => {
    const result = validateMoneyInput('10.5000', 'INR');
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected a successful parse');
    expect(formatMoney(result.value)).toBe('10.5000');
    expect(result.canonical).toBe('10.5000');
    expect(result.currency).toBe('INR');
  });

  it('rejects an invalid currency', () => {
    const result = validateMoneyInput('10.5000', 'rupees');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected a currency failure');
    expect(result.code).toBe('INVALID_CURRENCY');
  });
});
