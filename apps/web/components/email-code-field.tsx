'use client';

import { useEffect, useState } from 'react';
import { ApiRequestError } from '../lib/api';
import { control } from './learning-ui';

/** Six-digit code input with the browser's one-time-code autofill. */
export function EmailCodeField({
  value,
  onChange,
  disabled,
  label = 'Verification code',
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <label className="grid gap-2">
      {label}
      <input
        className={control + ' font-mono text-lg tracking-[0.4em]'}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
    </label>
  );
}

/** Seconds until another code may be requested; counts down to zero. */
export function useResendTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return [seconds, setSeconds] as const;
}

/** A readable message for errors from the code endpoints. Starts the timer on a rate limit. */
export function codeErrorMessage(error: unknown, setWait?: (seconds: number) => void): string {
  if (error instanceof ApiRequestError && error.code === 'RATE_LIMITED') {
    const wait = (error.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
    if (wait && setWait) setWait(wait);
    return wait
      ? `Too many requests. Try again in ${wait < 120 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`}.`
      : 'Too many requests. Try again shortly.';
  }
  return (error as Error).message;
}
