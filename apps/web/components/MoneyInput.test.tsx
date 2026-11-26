import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MoneyInputResult } from '../lib/money-input';
import { MoneyInput } from './MoneyInput';

function noopChange(): (value: string, result: MoneyInputResult) => void {
  return (_value: string, _result: MoneyInputResult): void => undefined;
}

describe('MoneyInput', () => {
  it.each(['1.23456', '-2.0000', 'abc'])('shows a validation error for %s', (raw) => {
    const onValueChange = noopChange();
    const { rerender } = render(
      <MoneyInput id="amount" label="Amount" value="" onValueChange={onValueChange} />,
    );
    rerender(<MoneyInput id="amount" label="Amount" value={raw} onValueChange={onValueChange} />);
    fireEvent.blur(screen.getByLabelText('Amount'));

    expect(screen.getByText(/at most four decimal places|greater than zero/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveAttribute('aria-invalid', 'true');
  });

  it('rejects a blank value through the callback', () => {
    const onValueChange = vi.fn(noopChange());
    render(<MoneyInput id="amount" label="Amount" value="10.0000" onValueChange={onValueChange} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '' } });

    expect(onValueChange).toHaveBeenCalledWith(
      '',
      expect.objectContaining({ ok: false, code: 'EMPTY' }),
    );
  });

  it('accepts 10.5000 and shows its canonical form', () => {
    const onValueChange = vi.fn(noopChange());
    render(<MoneyInput id="amount" label="Amount" value="" onValueChange={onValueChange} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10.5000' } });

    expect(onValueChange).toHaveBeenCalledWith(
      '10.5000',
      expect.objectContaining({ ok: true, canonical: '10.5000' }),
    );
  });
});
