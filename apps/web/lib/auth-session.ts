import type { AuthSession, TokenPair } from './api-contracts';

/**
 * Browser session storage.
 *
 * The demo keeps tokens in localStorage so a page reload does not lose the
 * login. In a production deployment the refresh token would live in an
 * HttpOnly cookie; this file is the single place to change that.
 */
const STORAGE_KEY = 'fincore.session.v1';
const CHANGE_EVENT = 'fincore-auth-change';

export function readSession(): AuthSession | null {
  const store = browserStorage();
  if (store === null) return null;

  const raw = store.getItem(STORAGE_KEY);
  if (raw === null) return null;

  try {
    const value: unknown = JSON.parse(raw);
    return isAuthSession(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  browserStorage()?.setItem(STORAGE_KEY, JSON.stringify(session));
  notifyChange();
}

export function saveTokens(tokens: TokenPair): void {
  const current = readSession();
  if (current === null) return;
  saveSession({ ...current, ...tokens });
}

export function clearSession(): void {
  browserStorage()?.removeItem(STORAGE_KEY);
  notifyChange();
}

export function getAccessToken(): string | null {
  return readSession()?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
  return readSession()?.refreshToken ?? null;
}

/** Subscribe to changes from this tab and from other tabs. Returns an unsubscribe function. */
export function subscribeToSession(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onStorage = (event: StorageEvent): void => {
    if (event.key === STORAGE_KEY) listener();
  };
  const onLocalChange = (): void => {
    listener();
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE_EVENT, onLocalChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE_EVENT, onLocalChange);
  };
}

function notifyChange(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function browserStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isAuthSession(value: unknown): value is AuthSession {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.accessToken === 'string' &&
    typeof candidate.refreshToken === 'string' &&
    typeof candidate.accessTokenExpiresAt === 'string' &&
    typeof candidate.refreshTokenExpiresAt === 'string' &&
    isAuthUser(candidate.user)
  );
}

function isAuthUser(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.email === 'string' &&
    typeof candidate.role === 'string' &&
    (candidate.customerId === null || typeof candidate.customerId === 'string')
  );
}
