'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Dispatch, ReactElement, ReactNode, SetStateAction } from 'react';
import {
  getProfile,
  logout as apiLogout,
  readSession,
  subscribeToSession,
} from '../lib/api-client';
import { saveSession } from '../lib/auth-session';
import type { AuthSession, AuthUser } from '../lib/api-client';

interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly user: AuthUser | null;
  readonly ready: boolean;
  readonly signIn: (session: AuthSession) => void;
  readonly signOut: () => Promise<void>;
  readonly refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Replace only the user copy; tokens and expiry times must not be disturbed. */
function withUser(session: AuthSession | null, user: AuthUser): AuthSession | null {
  if (session === null) return null;
  const next = { ...session, user };
  saveSession(next);
  return next;
}

function useProfileSync(
  accessToken: string | undefined,
  setSession: Dispatch<SetStateAction<AuthSession | null>>,
): void {
  useEffect(() => {
    if (accessToken === undefined) return;
    let cancelled = false;

    void getProfile()
      .then((response) => {
        if (!cancelled) setSession((current) => withUser(current, response.data.user));
      })
      .catch(() => {
        // A rejected token is cleared by the API client and the storage event
        // updates the UI. Network failures should not sign anyone out.
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, setSession]);
}

/**
 * Holds the browser session in React state and mirrors it to localStorage.
 * Every page reads the same object, so signing in or out updates the nav and
 * all open screens without a reload.
 */
export function AuthProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSession(readSession());
    setReady(true);
    return subscribeToSession(() => {
      setSession(readSession());
    });
  }, []);

  useProfileSync(session?.accessToken, setSession);

  const signIn = useCallback((next: AuthSession): void => {
    saveSession(next);
    setSession(next);
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    await apiLogout();
    setSession(null);
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    const response = await getProfile();
    setSession((current) => withUser(current, response.data.user));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ session, user: session?.user ?? null, ready, signIn, signOut, refreshProfile }),
    [session, ready, signIn, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
