'use client';

import { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { validateMoneyInput } from '../lib/money-input';
import type { MoneyInputResult } from '../lib/money-input';

export interface MoneyInputProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onValueChange: (value: string, result: MoneyInputResult) => void;
  readonly currency?: string;
  readonly hint?: string;
  readonly disabled?: boolean;
}

export function MoneyInput({
  id,
  label,
  value,
  onValueChange,
  currency = 'INR',
  hint,
  disabled = false,
}: MoneyInputProps): ReactElement {
  const [touched, setTouched] = useState(false);
  const result = validateMoneyInput(value, currency);
  const error = visibleError(touched, value, result);
  const helpText = helpTextFor(value, result, hint);
  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const next = event.target.value;
    setTouched(true);
    onValueChange(next, validateMoneyInput(next, currency));
  };

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <p className="text-xs text-slate-500">Currency {currency} · up to four decimal places</p>
      <input
        id={id}
        name={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={handleChange}
        onBlur={() => {
          setTouched(true);
        }}
        disabled={disabled}
        aria-invalid={error !== undefined}
        aria-describedby={descriptionIds(id, helpText, error)}
        className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-200 disabled:bg-slate-100 ${
          error === undefined ? 'border-slate-300' : 'border-rose-400'
        }`}
        placeholder="10.5000"
      />
      <MoneyInputMessages
        id={id}
        helpText={error === undefined ? helpText : undefined}
        error={error}
      />
    </div>
  );
}

function visibleError(
  touched: boolean,
  value: string,
  result: MoneyInputResult,
): string | undefined {
  if (!touched || value.trim() === '' || result.ok) return undefined;
  return result.error;
}

function helpTextFor(
  value: string,
  result: MoneyInputResult,
  hint: string | undefined,
): string | undefined {
  if (value.trim() === '' || !result.ok) return hint;
  return `Exact amount: ${result.canonical} ${result.currency}`;
}

interface MoneyInputMessagesProps {
  readonly id: string;
  readonly helpText: string | undefined;
  readonly error: string | undefined;
}

function MoneyInputMessages({ id, helpText, error }: MoneyInputMessagesProps): ReactElement | null {
  if (error !== undefined) {
    return (
      <p id={`${id}-error`} aria-live="polite" className="text-sm text-rose-700">
        {error}
      </p>
    );
  }
  if (helpText !== undefined) {
    return (
      <p id={`${id}-hint`} className="text-xs text-slate-500">
        {helpText}
      </p>
    );
  }
  return null;
}

function descriptionIds(
  id: string,
  hint: string | undefined,
  error: string | undefined,
): string | undefined {
  const ids = [
    error === undefined && hint !== undefined ? `${id}-hint` : null,
    error === undefined ? null : `${id}-error`,
  ].filter((value): value is string => value !== null);
  return ids.length === 0 ? undefined : ids.join(' ');
}
