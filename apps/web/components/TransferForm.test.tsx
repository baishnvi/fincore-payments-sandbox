import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TransferRequest } from '../lib/api-client';
import { TransferForm } from './TransferForm';
import type { TransferSubmitResult } from './TransferForm';

const accounts = [
  { id: 'acct-1', label: 'Aarav Demo Wallet' },
  { id: 'acct-2', label: 'Neha Demo Savings' },
] as const;

function successfulSubmit(): (request: TransferRequest) => Promise<TransferSubmitResult> {
  return (_request: TransferRequest): Promise<TransferSubmitResult> =>
    Promise.resolve({ requestId: 'req-test' });
}

describe('TransferForm', () => {
  it('submits an exact decimal string and a supplied idempotency key', async () => {
    const submitTransfer = vi.fn(successfulSubmit());
    render(
      <TransferForm
        accounts={accounts}
        submitTransfer={submitTransfer}
        createIdempotencyKey={() => 'idem-test'}
      />,
    );

    fireEvent.change(screen.getByLabelText('From account'), { target: { value: 'acct-1' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'acct-2' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10.5000' } });
    fireEvent.click(screen.getByRole('button', { name: /submit transfer/i }));

    await waitFor(() => {
      expect(submitTransfer).toHaveBeenCalledWith({
        fromAccountId: 'acct-1',
        toAccountId: 'acct-2',
        amount: '10.5000',
        currency: 'INR',
        idempotencyKey: 'idem-test',
      });
    });
  });

  it('shows validation errors and does not call the API', () => {
    const submitTransfer = vi.fn(successfulSubmit());
    render(<TransferForm accounts={accounts} submitTransfer={submitTransfer} />);

    fireEvent.click(screen.getByRole('button', { name: /submit transfer/i }));

    expect(screen.getByRole('alert')).toHaveTextContent('Select a source account.');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount.');
    expect(submitTransfer).not.toHaveBeenCalled();
  });

  it('rejects transfers between the same account', () => {
    const submitTransfer = vi.fn(successfulSubmit());
    render(<TransferForm accounts={accounts} submitTransfer={submitTransfer} />);

    fireEvent.change(screen.getByLabelText('From account'), { target: { value: 'acct-1' } });
    fireEvent.change(screen.getByLabelText('To account'), { target: { value: 'acct-1' } });
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '10.5000' } });
    fireEvent.click(screen.getByRole('button', { name: /submit transfer/i }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose two different accounts.');
    expect(submitTransfer).not.toHaveBeenCalled();
  });
});
