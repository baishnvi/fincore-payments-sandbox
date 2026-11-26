import { money, parseCurrency } from '@fincore/shared';
import type { Money } from '@fincore/shared';
import { ApiClientError } from './api-errors';
import type {
  AccountView,
  AuthSession,
  AuthUser,
  BeneficiaryView,
  DisputeReceipt,
  HealthStatus,
  LoginChallenge,
  Profile,
  RiskScoreView,
  TokenPair,
  TransactionView,
  TransferReceipt,
} from './api-contracts';

type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readOptionalString(record: UnknownRecord, key: string): string | undefined {
  const value = record[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`Expected "${key}" to be a string`);
  return value;
}

export function readString(record: UnknownRecord, key: string): string {
  const value = readOptionalString(record, key);
  if (value === undefined || value.trim() === '') throw new Error(`Missing "${key}"`);
  return value;
}

export function readRequestId(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) return fallback;
  return readOptionalString(payload, 'requestId') ?? fallback;
}

export function readEnvelope<T>(payload: unknown, parseData: (value: unknown) => T): T {
  if (!isRecord(payload)) throw new Error('Expected a JSON object');
  if (!('data' in payload)) throw new Error('Response is missing "data"');
  return parseData(payload.data);
}

export function readApiError(
  payload: unknown,
  status: number,
  fallback: string,
  fallbackRequestId: string,
): ApiClientError {
  const requestId = readRequestId(payload, fallbackRequestId);
  if (isRecord(payload) && isRecord(payload.error)) {
    const code = readOptionalString(payload.error, 'code') ?? 'UNKNOWN_ERROR';
    const message = readOptionalString(payload.error, 'message') ?? fallback;
    return new ApiClientError(code, message, status, requestId);
  }
  return new ApiClientError('UNKNOWN_ERROR', fallback, status, requestId);
}

export function parseAccounts(value: unknown): readonly AccountView[] {
  return readArray(value, 'accounts').map((row) => {
    const id = readString(row, 'id');
    const name = readOptionalString(row, 'name') ?? readOptionalString(row, 'label') ?? id;
    const numberMasked =
      readOptionalString(row, 'maskedNumber') ?? readOptionalString(row, 'number') ?? '••••';
    const status = readOptionalString(row, 'status') ?? 'active';
    return { id, name, numberMasked, balance: readMoney(row, 'balance', 'currency'), status };
  });
}

export function parseTransactions(value: unknown): readonly TransactionView[] {
  return readArray(value, 'transactions').map((row) => {
    const id = readString(row, 'id');
    const counterparty =
      readOptionalString(row, 'counterparty') ?? readOptionalString(row, 'description');
    const rawDirection =
      readOptionalString(row, 'direction') ?? readOptionalString(row, 'type') ?? 'debit';
    const direction: TransactionView['direction'] = rawDirection === 'credit' ? 'credit' : 'debit';
    return {
      id,
      reference: readOptionalString(row, 'reference') ?? id,
      amount: readMoney(row, 'amount', 'currency'),
      direction,
      status: readOptionalString(row, 'status') ?? 'posted',
      createdAt: readOptionalString(row, 'createdAt') ?? '—',
      ...(counterparty === undefined ? {} : { counterparty }),
    };
  });
}

export function parseTransferReceipt(value: unknown): TransferReceipt {
  const row = asRecord(value, 'transfer receipt');
  return {
    id: readString(row, 'id'),
    status: readOptionalString(row, 'status') ?? 'pending',
    fromAccountId: readString(row, 'fromAccountId'),
    toAccountId: readOptionalString(row, 'toAccountId') ?? null,
    amount: readMoney(row, 'amount', 'currency'),
    createdAt: readOptionalString(row, 'createdAt') ?? '—',
  };
}

export function parseDisputeReceipt(value: unknown): DisputeReceipt {
  const row = asRecord(value, 'dispute receipt');
  return {
    id: readString(row, 'id'),
    transactionId: readString(row, 'transactionId'),
    status: readOptionalString(row, 'status') ?? 'open',
    createdAt: readOptionalString(row, 'createdAt') ?? '—',
  };
}

export function parseRiskScore(value: unknown): RiskScoreView {
  const row = asRecord(value, 'risk score');
  const rawScore = row.score;
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
    throw new Error('Expected "score" to be a finite number');
  }
  return {
    customerId: readString(row, 'customerId'),
    score: rawScore,
    band: readOptionalString(row, 'band') ?? 'unknown',
    evaluatedAt: readOptionalString(row, 'evaluatedAt') ?? '—',
    reasons: readStringArray(row, 'reasons'),
  };
}

export function parseLoginChallenge(value: unknown): LoginChallenge {
  const row = asRecord(value, 'login challenge');
  const devCode = readOptionalString(row, 'devCode');
  return {
    challengeId: readString(row, 'challengeId'),
    expiresAt: readOptionalString(row, 'expiresAt') ?? '—',
    ...(devCode === undefined ? {} : { devCode }),
  };
}

export function parseTokenPair(value: unknown): TokenPair {
  const row = asRecord(value, 'token pair');
  return {
    accessToken: readString(row, 'accessToken'),
    refreshToken: readString(row, 'refreshToken'),
    accessTokenExpiresAt: readOptionalString(row, 'accessTokenExpiresAt') ?? '—',
    refreshTokenExpiresAt: readOptionalString(row, 'refreshTokenExpiresAt') ?? '—',
  };
}

export function parseAuthUser(value: unknown): AuthUser {
  const row = asRecord(value, 'user');
  return {
    id: readString(row, 'id'),
    email: readString(row, 'email'),
    role: readString(row, 'role'),
    customerId: readOptionalString(row, 'customerId') ?? null,
  };
}

export function parseAuthSession(value: unknown): AuthSession {
  const row = asRecord(value, 'auth session');
  return { ...parseTokenPair(row), user: parseAuthUser(row.user) };
}

export function parseProfile(value: unknown): Profile {
  const row = asRecord(value, 'profile');
  return {
    user: parseAuthUser(row.user),
    permissions: readStringArray(row, 'permissions'),
  };
}

export function parseBeneficiaries(value: unknown): readonly BeneficiaryView[] {
  return readArray(value, 'beneficiaries').map((row) => ({
    id: readString(row, 'id'),
    label: readString(row, 'label'),
    accountNumberLast4: readString(row, 'accountNumberLast4'),
    bankCode: readString(row, 'bankCode'),
    currency: readString(row, 'currency'),
    status: readOptionalString(row, 'status') ?? 'active',
  }));
}

export function parseHealth(value: unknown, name: string, baseUrl: string): HealthStatus {
  const row = isRecord(value) && isRecord(value.data) ? value.data : value;
  if (!isRecord(row)) throw new Error('Expected a health object');
  const status = readOptionalString(row, 'status') ?? 'unknown';
  const detail = readOptionalString(row, 'detail') ?? readOptionalString(row, 'message');
  return { name, status, baseUrl, ...(detail === undefined ? {} : { detail }) };
}

function asRecord(value: unknown, label: string): UnknownRecord {
  if (!isRecord(value)) throw new Error(`Expected ${label} to be an object`);
  return value;
}

function readArray(value: unknown, label: string): readonly UnknownRecord[] {
  if (!Array.isArray(value)) throw new Error(`Expected ${label} to be an array`);
  const items = value as readonly unknown[];
  return items.map((item, index) => asArrayItem(item, label, index));
}

function asArrayItem(item: unknown, label: string, index: number): UnknownRecord {
  if (!isRecord(item)) throw new Error(`Expected ${label}[${String(index)}] to be an object`);
  return item;
}

function readStringArray(record: UnknownRecord, key: string): readonly string[] {
  const value = record[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`Expected "${key}" to be an array`);
  const items = value as readonly unknown[];
  return items.map((item, index) => {
    if (typeof item !== 'string') {
      throw new Error(`Expected ${key}[${String(index)}] to be a string`);
    }
    return item;
  });
}

function readMoney(record: UnknownRecord, amountKey: string, currencyKey: string): Money {
  const rawAmount = readString(record, amountKey);
  const currency = parseCurrency(readString(record, currencyKey));
  return money(rawAmount, currency);
}
