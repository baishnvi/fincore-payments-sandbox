'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { SyntheticEvent, ReactElement } from 'react';
import { useAuth } from '../../components/AuthProvider';
import { ErrorSummary } from '../../components/ErrorSummary';
import { LoadingState } from '../../components/LoadingState';
import { StatusBadge } from '../../components/StatusBadge';
import { completeLogin, describeApiError, startLogin } from '../../lib/api-client';
import type { LoginChallenge } from '../../lib/api-client';

const DEMO_USERS = [
  { email: 'customer@fincore.test', label: 'Customer' },
  { email: 'support@fincore.test', label: 'Support' },
  { email: 'ops@fincore.test', label: 'Operations' },
  { email: 'finance@fincore.test', label: 'Finance' },
  { email: 'admin@fincore.test', label: 'Admin' },
] as const;

const DEMO_PASSWORD = 'DemoPass!234';

export default function LoginPage(): ReactElement {
  const router = useRouter();
  const { session, signIn, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(false);

  const beginLogin = async (): Promise<void> => {
    if (email.trim() === '' || password === '') {
      setErrors(['Enter both an email address and a password.']);
      return;
    }

    setLoading(true);
    setErrors([]);
    try {
      const response = await startLogin(email.trim(), password);
      setChallenge(response.data);
      setCode(response.data.devCode ?? '');
      setPassword('');
    } catch (error: unknown) {
      setErrors([describeApiError(error, 'Login could not be started.')]);
    } finally {
      setLoading(false);
    }
  };

  const verify = async (): Promise<void> => {
    if (challenge === null) return;
    if (code.trim() === '') {
      setErrors(['Enter the six-digit code.']);
      return;
    }

    setLoading(true);
    setErrors([]);
    try {
      const response = await completeLogin(challenge.challengeId, code.trim());
      signIn(response.data);
      router.push('/accounts');
    } catch (error: unknown) {
      setErrors([describeApiError(error, 'The code could not be verified.')]);
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void beginLogin();
  };

  const handleVerifySubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void verify();
  };

  const reset = (): void => {
    setChallenge(null);
    setCode('');
    setErrors([]);
    setPassword('');
  };

  if (session !== null) {
    return (
      <section className="mx-auto max-w-2xl space-y-6">
        <header>
          <h1 className="text-2xl font-bold text-slate-900">You are signed in</h1>
          <p className="mt-1 text-sm text-slate-600">
            The browser is holding a simulated session for {session.user.email}.
          </p>
        </header>
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-6">
          <p className="font-semibold text-emerald-900">Session active</p>
          <p className="text-sm text-emerald-800">Email: {session.user.email}</p>
          <p className="text-sm text-emerald-800">Role: {session.user.role}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                router.push('/accounts');
              }}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Go to accounts
            </button>
            <button
              type="button"
              onClick={() => {
                void signOut();
              }}
              className="rounded-lg border border-emerald-300 px-4 py-2 text-sm font-medium text-emerald-900"
            >
              Sign out
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Login</h1>
          <p className="mt-1 text-sm text-slate-600">
            Password first, then the simulated six-digit MFA code.
          </p>
        </div>
        <StatusBadge tone="info">Simulation only</StatusBadge>
      </header>
      <ErrorSummary errors={errors} title="Login not completed" />
      {loading ? (
        <LoadingState label={challenge === null ? 'Contacting the auth service…' : 'Verifying…'} />
      ) : null}

      {challenge === null ? (
        <LoginForm
          email={email}
          password={password}
          loading={loading}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onSubmit={handleLoginSubmit}
        />
      ) : (
        <MfaForm
          challenge={challenge}
          code={code}
          loading={loading}
          onCodeChange={setCode}
          onSubmit={handleVerifySubmit}
          onReset={reset}
        />
      )}

      <DemoCredentials
        disabled={loading || challenge !== null}
        onPick={(value) => {
          setEmail(value);
          setPassword(DEMO_PASSWORD);
          setErrors([]);
        }}
      />

      <p className="text-xs text-slate-500">
        Never enter real credentials; every user and balance here is fictional.
      </p>
    </section>
  );
}

interface LoginFormProps {
  readonly email: string;
  readonly password: string;
  readonly loading: boolean;
  readonly onEmailChange: (value: string) => void;
  readonly onPasswordChange: (value: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}

function LoginForm(props: LoginFormProps): ReactElement {
  return (
    <form
      onSubmit={props.onSubmit}
      noValidate
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="space-y-1">
        <label htmlFor="loginEmail" className="block text-sm font-medium text-slate-800">
          Email
        </label>
        <input
          id="loginEmail"
          type="email"
          autoComplete="username"
          value={props.email}
          onChange={(event) => {
            props.onEmailChange(event.target.value);
          }}
          disabled={props.loading}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="loginPassword" className="block text-sm font-medium text-slate-800">
          Password
        </label>
        <input
          id="loginPassword"
          type="password"
          autoComplete="current-password"
          value={props.password}
          onChange={(event) => {
            props.onPasswordChange(event.target.value);
          }}
          disabled={props.loading}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>
      <button
        type="submit"
        disabled={props.loading}
        className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
      >
        {props.loading ? 'Starting…' : 'Continue'}
      </button>
    </form>
  );
}

interface MfaFormProps {
  readonly challenge: LoginChallenge;
  readonly code: string;
  readonly loading: boolean;
  readonly onCodeChange: (value: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
  readonly onReset: () => void;
}

function MfaForm(props: MfaFormProps): ReactElement {
  return (
    <form
      onSubmit={props.onSubmit}
      noValidate
      className="space-y-4 rounded-xl border border-sky-200 bg-sky-50 p-6 shadow-sm"
    >
      <div>
        <p className="font-semibold text-sky-900">Enter the second factor</p>
        <p className="mt-1 text-sm text-sky-800">
          Challenge {props.challenge.challengeId.slice(0, 8)}… expires at{' '}
          {formatDate(props.challenge.expiresAt)}.
        </p>
        {props.challenge.devCode === undefined ? null : (
          <p className="mt-2 rounded-lg bg-white px-3 py-2 text-sm text-sky-900">
            Development code: <span className="font-mono font-semibold">{props.challenge.devCode}</span>
          </p>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor="mfaCode" className="block text-sm font-medium text-slate-800">
          Six-digit code
        </label>
        <input
          id="mfaCode"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={props.code}
          onChange={(event) => {
            props.onCodeChange(event.target.value.replace(/\D/g, ''));
          }}
          disabled={props.loading}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-lg tracking-widest"
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={props.loading}
          className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
        >
          {props.loading ? 'Verifying…' : 'Verify and sign in'}
        </button>
        <button
          type="button"
          onClick={props.onReset}
          disabled={props.loading}
          className="rounded-lg border border-sky-300 px-4 py-2 text-sm font-medium text-sky-900"
        >
          Start again
        </button>
      </div>
    </form>
  );
}

interface DemoCredentialsProps {
  readonly disabled: boolean;
  readonly onPick: (email: string) => void;
}

function DemoCredentials({ disabled, onPick }: DemoCredentialsProps): ReactElement {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-semibold text-slate-900">Demo users</p>
      <p className="mt-1 text-xs text-slate-500">
        Password for every account is <span className="font-mono">{DEMO_PASSWORD}</span>.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {DEMO_USERS.map((user) => (
          <button
            key={user.email}
            type="button"
            disabled={disabled}
            onClick={() => {
              onPick(user.email);
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {user.label} · {user.email}
          </button>
        ))}
      </div>
    </div>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString();
}
