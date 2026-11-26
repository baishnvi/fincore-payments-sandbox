import type { Money } from '@fincore/shared';

/**
 * View models used by the UI. The API sends decimal strings for money; the
 * client turns them into BigInt-backed Money before anything renders them.
 */
export interface AccountView {
  readonly id: string;
  readonly name: string;
  readonly numberMasked: string;
  readonly balance: Money;
  readonly status: string;
}

export interface TransactionView {
  readonly id: string;
  readonly reference: string;
  readonly amount: Money;
  readonly direction: 'credit' | 'debit';
  readonly status: string;
  readonly createdAt: string;
  readonly counterparty?: string;
}

export interface TransferRequest {
  readonly fromAccountId: string;
  /** Send either an internal account id or a saved beneficiary id, never both. */
  readonly toAccountId?: string;
  readonly beneficiaryId?: string;
  /** Canonical four-place decimal string, e.g. "10.5000". Never a number. */
  readonly amount: string;
  readonly currency: string;
  readonly idempotencyKey: string;
}

export interface TransferReceipt {
  readonly id: string;
  readonly status: string;
  readonly fromAccountId: string;
  /** Null when the money left the platform through a beneficiary. */
  readonly toAccountId: string | null;
  readonly amount: Money;
  readonly createdAt: string;
}

export interface DisputeRequest {
  readonly transactionId: string;
  readonly reason: string;
  readonly details: string;
}

export interface DisputeReceipt {
  readonly id: string;
  readonly transactionId: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface RiskScoreView {
  readonly customerId: string;
  /** A score out of 100. This is a rating, not money. */
  readonly score: number;
  readonly band: string;
  readonly evaluatedAt: string;
  readonly reasons: readonly string[];
}

export interface LoginChallenge {
  readonly challengeId: string;
  readonly expiresAt: string;
  /** Only returned outside production so the demo can be completed without a phone. */
  readonly devCode?: string;
}

export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly customerId: string | null;
}

export interface TokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessTokenExpiresAt: string;
  readonly refreshTokenExpiresAt: string;
}

export interface AuthSession extends TokenPair {
  readonly user: AuthUser;
}

export interface Profile {
  readonly user: AuthUser;
  readonly permissions: readonly string[];
}

export interface BeneficiaryView {
  readonly id: string;
  readonly label: string;
  readonly accountNumberLast4: string;
  readonly bankCode: string;
  readonly currency: string;
  readonly status: string;
}

export interface ServiceHealth {
  readonly name: string;
  readonly status: string;
  readonly baseUrl: string;
  readonly detail?: string;
}

/** Alias used by the typed API client when parsing /health responses. */
export type HealthStatus = ServiceHealth;
