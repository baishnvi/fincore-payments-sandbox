import { money } from '@fincore/shared';
import type { AccountView, RiskScoreView, TransactionView } from '../lib/api-contracts';

/**
 * Every value below is invented for the demo. Nothing here is a real customer,
 * account, balance or transaction. Money is built with the shared BigInt helper.
 */
export const demoAccounts: readonly AccountView[] = [
  {
    id: 'demo-wallet-aarav',
    name: 'Aarav Demo Wallet',
    numberMasked: '•••• 1042',
    balance: money('1250.5000', 'INR'),
    status: 'active',
  },
  {
    id: 'demo-bank-neha',
    name: 'Neha Demo Savings',
    numberMasked: '•••• 7781',
    balance: money('8420.0000', 'INR'),
    status: 'active',
  },
  {
    id: 'demo-wallet-kabir',
    name: 'Kabir Demo Travel Wallet',
    numberMasked: '•••• 3309',
    balance: money('75.2500', 'INR'),
    status: 'frozen',
  },
];

export const demoTransactions: readonly TransactionView[] = [
  {
    id: 'demo-txn-1001',
    reference: 'FC-DEMO-1001',
    amount: money('250.0000', 'INR'),
    direction: 'debit',
    status: 'posted',
    createdAt: '2026-11-20T10:15:00Z',
    counterparty: 'Meera Demo Shop',
  },
  {
    id: 'demo-txn-1002',
    reference: 'FC-DEMO-1002',
    amount: money('1200.7500', 'INR'),
    direction: 'credit',
    status: 'posted',
    createdAt: '2026-11-18T08:30:00Z',
    counterparty: 'Fictional payroll credit',
  },
  {
    id: 'demo-txn-1003',
    reference: 'FC-DEMO-1003',
    amount: money('49.9900', 'INR'),
    direction: 'debit',
    status: 'pending',
    createdAt: '2026-11-17T19:05:00Z',
    counterparty: 'Rohan Demo Cafe',
  },
];

export const demoRiskScore: RiskScoreView = {
  customerId: 'demo-customer-aarav',
  score: 18,
  band: 'low',
  evaluatedAt: '2026-11-21T09:00:00Z',
  reasons: ['Fictional demo profile', 'No disputed transactions in the sample'],
};

export const demoDisputeReasons: readonly string[] = [
  'Unrecognised transaction',
  'Duplicate charge',
  'Amount mismatch',
  'Goods or service not received',
  'Other',
];
