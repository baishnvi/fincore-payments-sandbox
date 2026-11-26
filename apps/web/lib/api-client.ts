import { ApiClientError } from './api-errors';
import {
  parseAccounts,
  parseAuthSession,
  parseBeneficiaries,
  parseDisputeReceipt,
  parseHealth,
  parseLoginChallenge,
  parseProfile,
  parseRiskScore,
  parseTokenPair,
  parseTransactions,
  parseTransferReceipt,
  readApiError,
  readEnvelope,
  readRequestId,
} from './api-parse';
import { clearSession, getAccessToken, getRefreshToken, saveSession, saveTokens } from './auth-session';
import { createRequestId } from './ids';
import type {
  AccountView,
  AuthSession,
  BeneficiaryView,
  DisputeReceipt,
  DisputeRequest,
  HealthStatus,
  LoginChallenge,
  Profile,
  RiskScoreView,
  TokenPair,
  TransactionView,
  TransferReceipt,
  TransferRequest,
} from './api-contracts';

export { ApiClientError } from './api-errors';
export { readSession, subscribeToSession } from './auth-session';
export type {
  AccountView,
  AuthSession,
  AuthUser,
  BeneficiaryView,
  DisputeReceipt,
  DisputeRequest,
  HealthStatus,
  LoginChallenge,
  Profile,
  RiskScoreView,
  ServiceHealth,
  TransactionView,
  TransferReceipt,
  TransferRequest,
} from './api-contracts';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4100';
const ANALYTICS_BASE_URL = process.env.NEXT_PUBLIC_ANALYTICS_BASE_URL ?? 'http://127.0.0.1:8100';

export interface ApiResponse<T> {
  readonly data: T;
  readonly requestId: string;
}

type AuthMode = 'none' | 'optional' | 'required';

interface RequestOptions {
  readonly method: 'GET' | 'POST' | 'PATCH';
  readonly body?: string;
  readonly enveloped?: boolean;
  readonly auth?: AuthMode;
  readonly retryOnUnauthorized?: boolean;
}

export function listAccounts(): Promise<ApiResponse<readonly AccountView[]>> {
  return call('/accounts', { method: 'GET', auth: 'required' }, API_BASE_URL, parseAccounts);
}

export function listBeneficiaries(): Promise<ApiResponse<readonly BeneficiaryView[]>> {
  return call(
    '/beneficiaries',
    { method: 'GET', auth: 'required' },
    API_BASE_URL,
    parseBeneficiaries,
  );
}

export function createTransfer(input: TransferRequest): Promise<ApiResponse<TransferReceipt>> {
  return call(
    '/transfers',
    { method: 'POST', body: json(input), auth: 'required' },
    API_BASE_URL,
    parseTransferReceipt,
  );
}

export function listTransactions(): Promise<ApiResponse<readonly TransactionView[]>> {
  return call('/transactions', { method: 'GET', auth: 'required' }, API_BASE_URL, parseTransactions);
}

export function createDispute(input: DisputeRequest): Promise<ApiResponse<DisputeReceipt>> {
  return call(
    '/disputes',
    { method: 'POST', body: json(input), auth: 'required' },
    API_BASE_URL,
    parseDisputeReceipt,
  );
}

export function getRiskScore(customerId: string): Promise<ApiResponse<RiskScoreView>> {
  const path = `/risk/score?customerId=${encodeURIComponent(customerId)}`;
  return call(path, { method: 'GET', auth: 'required' }, API_BASE_URL, parseRiskScore);
}

export function startLogin(email: string, password: string): Promise<ApiResponse<LoginChallenge>> {
  return call(
    '/auth/login',
    { method: 'POST', body: json({ email, password }), auth: 'none' },
    API_BASE_URL,
    parseLoginChallenge,
  );
}

export async function completeLogin(
  challengeId: string,
  code: string,
): Promise<ApiResponse<AuthSession>> {
  const response = await call(
    '/auth/mfa/verify',
    { method: 'POST', body: json({ challengeId, code }), auth: 'none' },
    API_BASE_URL,
    parseAuthSession,
  );
  saveSession(response.data);
  return response;
}

export function getProfile(): Promise<ApiResponse<Profile>> {
  return call('/auth/me', { method: 'GET', auth: 'required' }, API_BASE_URL, parseProfile);
}

/** Best-effort server-side revoke; the local session is always cleared. */
export async function logout(): Promise<void> {
  const token = getAccessToken();
  try {
    if (token !== null) {
      await fetch(joinUrl(API_BASE_URL, '/auth/logout'), {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      });
    }
  } catch {
    // Offline or the server is down: local sign-out still succeeds.
  } finally {
    clearSession();
  }
}

export function getApiHealth(): Promise<ApiResponse<HealthStatus>> {
  const parse = (value: unknown): HealthStatus => parseHealth(value, 'api', API_BASE_URL);
  return call('/health', { method: 'GET', enveloped: false, auth: 'none' }, API_BASE_URL, parse);
}

export function getAnalyticsHealth(): Promise<ApiResponse<HealthStatus>> {
  const parse = (value: unknown): HealthStatus =>
    parseHealth(value, 'analytics', ANALYTICS_BASE_URL);
  return call(
    '/health',
    { method: 'GET', enveloped: false, auth: 'none' },
    ANALYTICS_BASE_URL,
    parse,
  );
}

export function describeApiError(error: unknown, fallback: string): string {
  return error instanceof ApiClientError ? error.message : fallback;
}

async function call<T>(
  path: string,
  options: RequestOptions,
  baseUrl: string,
  parse: (value: unknown) => T,
): Promise<ApiResponse<T>> {
  const requestId = createRequestId('req');
  let response = await send(path, options, baseUrl, requestId);

  if (response.status === 401 && options.auth !== 'none' && options.retryOnUnauthorized !== false) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      response = await send(path, { ...options, retryOnUnauthorized: false }, baseUrl, requestId);
    } else {
      clearSession();
    }
  }

  const payload = await readPayload(response, requestId);
  if (!response.ok) {
    throw readApiError(
      payload,
      response.status,
      `Request failed (${String(response.status)})`,
      requestId,
    );
  }

  const data = options.enveloped === false ? parse(payload) : readEnvelope(payload, parse);
  return { data, requestId: readRequestId(payload, requestId) };
}

async function send(
  path: string,
  options: RequestOptions,
  baseUrl: string,
  requestId: string,
): Promise<Response> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-request-id': requestId,
  };

  if (options.auth !== 'none') {
    const token = getAccessToken();
    if (token !== null) headers.authorization = `Bearer ${token}`;
  }

  const init: RequestInit = {
    method: options.method,
    headers,
    ...(options.body === undefined ? {} : { body: options.body }),
  };

  try {
    return await fetch(joinUrl(baseUrl, path), init);
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 'Service is unreachable', 0, requestId);
  }
}

/**
 * Rotating refresh tokens are single-use, so concurrent 401s must share one
 * refresh request. The promise is cached until it settles.
 */
let refreshInFlight: Promise<boolean> | null = null;

function refreshAccessToken(): Promise<boolean> {
  if (refreshInFlight !== null) return refreshInFlight;

  const refreshToken = getRefreshToken();
  if (refreshToken === null) return Promise.resolve(false);

  refreshInFlight = (async (): Promise<boolean> => {
    try {
      const response = await fetch(joinUrl(API_BASE_URL, '/auth/refresh'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) return false;

      const payload: unknown = await response.json();
      const tokens: TokenPair = readEnvelope(payload, parseTokenPair);
      saveTokens(tokens);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function readPayload(response: Response, requestId: string): Promise<unknown> {
  if (response.status === 204) return null;
  try {
    const payload: unknown = await response.json();
    return payload;
  } catch {
    throw new ApiClientError(
      'BAD_RESPONSE',
      'Response was not valid JSON',
      response.status,
      requestId,
    );
  }
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, '')}${path}`;
}

function json(value: object): string {
  return JSON.stringify(value);
}
