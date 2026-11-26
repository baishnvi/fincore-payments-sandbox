import { money } from '@fincore/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AccountList } from './AccountList';

describe('AccountList', () => {
  it('renders a balance derived from BigInt units', () => {
    render(
      <AccountList
        accounts={[
          {
            id: 'acct-1',
            name: 'Aarav Demo Wallet',
            numberMasked: '•••• 1042',
            balance: money('1250.5000', 'INR'),
            status: 'active',
          },
        ]}
      />,
    );

    expect(screen.getByText('Aarav Demo Wallet')).toBeInTheDocument();
    expect(screen.getByText('1250.5000')).toBeInTheDocument();
    expect(screen.getByText('INR')).toBeInTheDocument();
  });

  it('renders an empty state', () => {
    render(<AccountList accounts={[]} />);
    expect(screen.getByText('No accounts to display.')).toBeInTheDocument();
  });
});
