'use client';

import { useState } from 'react';
import type { SyntheticEvent, ReactElement } from 'react';
import { describeApiError } from '../lib/api-client';
import type { TransferRequest } from '../lib/api-client';
import { createRequestId } from '../lib/ids';
import { validateMoneyInput } from '../lib/money-input';
import type { MoneyInputResult } from '../lib/money-input';
import { ErrorSummary } from './ErrorSummary';
import { LoadingState } from './LoadingState';
import { MoneyInput } from './MoneyInput';

export interface AccountOption {
  readonly id: string;
  readonly label: string;
}

export interface TransferSubmitResult {
  readonly requestId: string;
}

export interface TransferFormProps {
  readonly accounts: readonly AccountOption[];
  /** Saved beneficiaries are offered in the same destination picker. */
  readonly beneficiaries?: readonly AccountOption[];
  readonly submitTransfer: (request: TransferRequest) => Promise<TransferSubmitResult>;
  readonly createIdempotencyKey?: () => string;
  readonly currency?: string;
}

const BENEFICIARY_PREFIX = 'beneficiary:';

type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

export function TransferForm({
  accounts,
  beneficiaries = [],
  submitTransfer,
  createIdempotencyKey,
  currency = 'INR',
}: TransferFormProps): ReactElement {
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [amountResult, setAmountResult] = useState<MoneyInputResult>(() =>
    validateMoneyInput('', currency),
  );
  const { errors, status, requestId, submit } = useTransferSubmit({
    fromAccountId,
    toAccountId,
    amountResult,
    currency,
    createIdempotencyKey,
    submitTransfer,
  });
  const handleAmountChange = (value: string, result: MoneyInputResult): void => {
    setAmount(value);
    setAmountResult(result);
  };
  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    submit();
  };
  if (accounts.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
        No accounts are available for a transfer.
      </p>
    );
  }
  return (
    <TransferFormView
      accounts={accounts}
      beneficiaries={beneficiaries}
      fromAccountId={fromAccountId}
      toAccountId={toAccountId}
      amount={amount}
      currency={currency}
      errors={errors}
      status={status}
      requestId={requestId}
      onFromChange={setFromAccountId}
      onToChange={setToAccountId}
      onAmountChange={handleAmountChange}
      onSubmit={handleSubmit}
    />
  );
}

interface TransferSubmitHookProps {
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amountResult: MoneyInputResult;
  readonly currency: string;
  readonly createIdempotencyKey: (() => string) | undefined;
  readonly submitTransfer: (request: TransferRequest) => Promise<TransferSubmitResult>;
}

interface TransferSubmitHookResult {
  readonly errors: readonly string[];
  readonly status: FormStatus;
  readonly requestId: string | null;
  readonly submit: () => void;
}

function useTransferSubmit(props: TransferSubmitHookProps): TransferSubmitHookResult {
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [status, setStatus] = useState<FormStatus>('idle');
  const [requestId, setRequestId] = useState<string | null>(null);

  const submit = (): void => {
    void runTransferSubmit({ ...props, setErrors, setStatus, setRequestId });
  };

  return { errors, status, requestId, submit };
}

interface SubmitContext {
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amountResult: MoneyInputResult;
  readonly currency: string;
  readonly createIdempotencyKey: (() => string) | undefined;
  readonly submitTransfer: (request: TransferRequest) => Promise<TransferSubmitResult>;
  readonly setErrors: (errors: readonly string[]) => void;
  readonly setStatus: (status: FormStatus) => void;
  readonly setRequestId: (requestId: string) => void;
}

async function runTransferSubmit(context: SubmitContext): Promise<void> {
  const validationErrors = validationErrorsFor(
    context.fromAccountId,
    context.toAccountId,
    context.amountResult,
  );
  if (validationErrors.length > 0 || !context.amountResult.ok) {
    context.setErrors(validationErrors);
    context.setStatus('error');
    return;
  }

  const beneficiaryId = context.toAccountId.startsWith(BENEFICIARY_PREFIX)
    ? context.toAccountId.slice(BENEFICIARY_PREFIX.length)
    : undefined;
  const request: TransferRequest = {
    fromAccountId: context.fromAccountId,
    ...(beneficiaryId === undefined
      ? { toAccountId: context.toAccountId }
      : { beneficiaryId }),
    amount: context.amountResult.canonical,
    currency: context.currency,
    idempotencyKey: context.createIdempotencyKey?.() ?? createRequestId('idem'),
  };
  context.setErrors([]);
  context.setStatus('submitting');
  try {
    const result = await context.submitTransfer(request);
    context.setRequestId(result.requestId);
    context.setStatus('success');
  } catch (error: unknown) {
    context.setErrors([describeApiError(error, 'The transfer could not be submitted.')]);
    context.setStatus('error');
  }
}

interface TransferFormViewProps {
  readonly accounts: readonly AccountOption[];
  readonly beneficiaries: readonly AccountOption[];
  readonly fromAccountId: string;
  readonly toAccountId: string;
  readonly amount: string;
  readonly currency: string;
  readonly errors: readonly string[];
  readonly status: FormStatus;
  readonly requestId: string | null;
  readonly onFromChange: (value: string) => void;
  readonly onToChange: (value: string) => void;
  readonly onAmountChange: (value: string, result: MoneyInputResult) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}

function TransferFormView(props: TransferFormViewProps): ReactElement {
  const busy = props.status === 'submitting';
  return (
    <form
      onSubmit={props.onSubmit}
      noValidate
      aria-busy={busy}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <ErrorSummary errors={props.errors} title="Transfer not submitted" />
      <TransferFields {...props} busy={busy} />
      <TransferFeedback status={props.status} requestId={props.requestId} />
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'Submitting…' : 'Submit transfer'}
      </button>
    </form>
  );
}

type TransferFieldsProps = Omit<
  TransferFormViewProps,
  'errors' | 'status' | 'requestId' | 'onSubmit'
> & {
  readonly busy: boolean;
};

function TransferFields(props: TransferFieldsProps): ReactElement {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <AccountSelect
          id="fromAccountId"
          label="From account"
          value={props.fromAccountId}
          onChange={props.onFromChange}
          accounts={props.accounts}
          disabled={props.busy}
        />
        <AccountSelect
          id="toAccountId"
          label="To account"
          value={props.toAccountId}
          onChange={props.onToChange}
          accounts={props.accounts}
          beneficiaries={props.beneficiaries}
          disabled={props.busy}
        />
      </div>
      <p className="text-xs text-slate-500">
        Choose another wallet for an internal transfer, or a saved beneficiary to send money out.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput
          id="transferAmount"
          label="Amount"
          value={props.amount}
          onValueChange={props.onAmountChange}
          currency={props.currency}
          disabled={props.busy}
          hint="Sent to the API as an exact decimal string."
        />
        <div className="space-y-1">
          <label htmlFor="transferCurrency" className="block text-sm font-medium text-slate-800">
            Currency
          </label>
          <input
            id="transferCurrency"
            value={props.currency}
            readOnly
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          />
        </div>
      </div>
    </div>
  );
}

interface TransferFeedbackProps {
  readonly status: FormStatus;
  readonly requestId: string | null;
}

function TransferFeedback({ status, requestId }: TransferFeedbackProps): ReactElement | null {
  if (status === 'submitting') return <LoadingState label="Submitting transfer…" />;
  if (status === 'success' && requestId !== null) {
    return (
      <p
        role="status"
        aria-live="polite"
        className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
      >
        Transfer submitted. Request id: {requestId}
      </p>
    );
  }
  return null;
}

interface AccountSelectProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly accounts: readonly AccountOption[];
  readonly beneficiaries?: readonly AccountOption[];
  readonly disabled: boolean;
}

function AccountSelect({
  id,
  label,
  value,
  onChange,
  accounts,
  beneficiaries = [],
  disabled,
}: AccountSelectProps): ReactElement {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        disabled={disabled}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-200"
      >
        <option value="">Select an account…</option>
        <optgroup label="Wallets">
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.label}
            </option>
          ))}
        </optgroup>
        {beneficiaries.length === 0 ? null : (
          <optgroup label="Beneficiaries">
            {beneficiaries.map((beneficiary) => (
              <option key={beneficiary.id} value={`${BENEFICIARY_PREFIX}${beneficiary.id}`}>
                {beneficiary.label}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

function validationErrorsFor(
  from: string,
  to: string,
  result: MoneyInputResult,
): readonly string[] {
  const errors: string[] = [];
  if (from === '') errors.push('Select a source account.');
  if (to === '') errors.push('Select a destination account.');
  if (from !== '' && from === to) errors.push('Choose two different accounts.');
  if (!result.ok) errors.push(result.error);
  return errors;
}
