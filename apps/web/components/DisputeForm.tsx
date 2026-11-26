'use client';

import { formatMoney } from '@fincore/shared';
import { useState } from 'react';
import type { SyntheticEvent, ReactElement } from 'react';
import { describeApiError } from '../lib/api-client';
import type {
  ApiResponse,
  DisputeReceipt,
  DisputeRequest,
  TransactionView,
} from '../lib/api-client';
import { ErrorSummary } from './ErrorSummary';
import { LoadingState } from './LoadingState';

export interface DisputeFormProps {
  readonly transactions: readonly TransactionView[];
  readonly reasons: readonly string[];
  readonly submitDispute: (request: DisputeRequest) => Promise<ApiResponse<DisputeReceipt>>;
}

type FormStatus = 'idle' | 'submitting' | 'success' | 'error';

export function DisputeForm({
  transactions,
  reasons,
  submitDispute,
}: DisputeFormProps): ReactElement {
  const [transactionId, setTransactionId] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [status, setStatus] = useState<FormStatus>('idle');
  const [disputeId, setDisputeId] = useState<string | null>(null);

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void runSubmit();
  };
  const runSubmit = async (): Promise<void> => {
    await runDisputeSubmit({
      transactionId,
      reason,
      details,
      submitDispute,
      setErrors,
      setStatus,
      setDisputeId,
    });
  };

  if (transactions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-6 text-sm text-slate-600">
        No transactions are available to dispute.
      </p>
    );
  }
  return (
    <DisputeFormView
      transactions={transactions}
      reasons={reasons}
      transactionId={transactionId}
      reason={reason}
      details={details}
      errors={errors}
      status={status}
      disputeId={disputeId}
      onTransactionChange={setTransactionId}
      onReasonChange={setReason}
      onDetailsChange={setDetails}
      onSubmit={handleSubmit}
    />
  );
}

interface SubmitContext {
  readonly transactionId: string;
  readonly reason: string;
  readonly details: string;
  readonly submitDispute: (request: DisputeRequest) => Promise<ApiResponse<DisputeReceipt>>;
  readonly setErrors: (errors: readonly string[]) => void;
  readonly setStatus: (status: FormStatus) => void;
  readonly setDisputeId: (disputeId: string) => void;
}

async function runDisputeSubmit(context: SubmitContext): Promise<void> {
  const errors = validationErrorsFor(context.transactionId, context.reason, context.details);
  if (errors.length > 0) {
    context.setErrors(errors);
    context.setStatus('error');
    return;
  }

  const request: DisputeRequest = {
    transactionId: context.transactionId,
    reason: context.reason,
    details: context.details.trim(),
  };
  context.setErrors([]);
  context.setStatus('submitting');
  try {
    const response = await context.submitDispute(request);
    context.setDisputeId(response.data.id);
    context.setStatus('success');
  } catch (error: unknown) {
    context.setErrors([describeApiError(error, 'The dispute could not be submitted.')]);
    context.setStatus('error');
  }
}

interface DisputeFormViewProps {
  readonly transactions: readonly TransactionView[];
  readonly reasons: readonly string[];
  readonly transactionId: string;
  readonly reason: string;
  readonly details: string;
  readonly errors: readonly string[];
  readonly status: FormStatus;
  readonly disputeId: string | null;
  readonly onTransactionChange: (value: string) => void;
  readonly onReasonChange: (value: string) => void;
  readonly onDetailsChange: (value: string) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}

function DisputeFormView(props: DisputeFormViewProps): ReactElement {
  const busy = props.status === 'submitting';
  return (
    <form
      onSubmit={props.onSubmit}
      noValidate
      aria-busy={busy}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <ErrorSummary errors={props.errors} title="Dispute not submitted" />
      <DisputeFields {...props} busy={busy} />
      <DisputeFeedback status={props.status} disputeId={props.disputeId} />
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'Submitting…' : 'Submit dispute'}
      </button>
    </form>
  );
}

type DisputeFieldsProps = Omit<
  DisputeFormViewProps,
  'errors' | 'status' | 'disputeId' | 'onSubmit'
> & { readonly busy: boolean };

function DisputeFields(props: DisputeFieldsProps): ReactElement {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="disputeTransaction" className="block text-sm font-medium text-slate-800">
            Transaction
          </label>
          <select
            id="disputeTransaction"
            value={props.transactionId}
            onChange={(event) => {
              props.onTransactionChange(event.target.value);
            }}
            disabled={props.busy}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Select a transaction…</option>
            {props.transactions.map((transaction) => (
              <option key={transaction.id} value={transaction.id}>
                {transactionLabel(transaction)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="disputeReason" className="block text-sm font-medium text-slate-800">
            Reason
          </label>
          <select
            id="disputeReason"
            value={props.reason}
            onChange={(event) => {
              props.onReasonChange(event.target.value);
            }}
            disabled={props.busy}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Select a reason…</option>
            {props.reasons.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>
      <DetailsField value={props.details} disabled={props.busy} onChange={props.onDetailsChange} />
    </div>
  );
}

interface DetailsFieldProps {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}

function DetailsField({ value, disabled, onChange }: DetailsFieldProps): ReactElement {
  return (
    <div className="space-y-1">
      <label htmlFor="disputeDetails" className="block text-sm font-medium text-slate-800">
        Details
      </label>
      <textarea
        id="disputeDetails"
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        rows={4}
        minLength={10}
        maxLength={2000}
        placeholder="What went wrong? Include the date and amount."
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      />
      <p className="text-xs text-slate-500">At least 10 characters. Synthetic data only.</p>
    </div>
  );
}

interface DisputeFeedbackProps {
  readonly status: FormStatus;
  readonly disputeId: string | null;
}

function DisputeFeedback({ status, disputeId }: DisputeFeedbackProps): ReactElement | null {
  if (status === 'submitting') return <LoadingState label="Submitting dispute…" />;
  if (status === 'success' && disputeId !== null) {
    return (
      <p
        role="status"
        aria-live="polite"
        className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
      >
        Dispute opened with reference {disputeId}.
      </p>
    );
  }
  return null;
}

function transactionLabel(transaction: TransactionView): string {
  return `${transaction.reference} · ${transaction.amount.currency} ${formatMoney(transaction.amount)}`;
}

function validationErrorsFor(
  transactionId: string,
  reason: string,
  details: string,
): readonly string[] {
  const errors: string[] = [];
  if (transactionId === '') errors.push('Select a transaction to dispute.');
  if (reason === '') errors.push('Select a reason.');
  if (details.trim().length < 10) errors.push('Describe the problem in at least 10 characters.');
  return errors;
}
