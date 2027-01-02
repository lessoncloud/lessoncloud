'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { passwordSchema } from '@lessoncloud/types';
import { control } from './learning-ui';
import { InlineProblem } from './ui/problem';

export function NewPasswordField({ disabled }: { disabled: boolean }) {
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  function validate(input: HTMLInputElement) {
    const result = passwordSchema.safeParse(input.value);
    const message = result.success
      ? ''
      : (result.error.issues[0]?.message ?? 'Check your password');
    input.setCustomValidity(message);
    return message;
  }
  return (
    <div className="grid gap-2">
      <label htmlFor="new-password">Password</label>
      <div className="relative">
        <input
          id="new-password"
          className={control + ' w-full pr-20'}
          name="password"
          autoComplete="new-password"
          type={visible ? 'text' : 'password'}
          minLength={12}
          maxLength={200}
          required
          disabled={disabled}
          aria-describedby="password-help"
          aria-invalid={!!error}
          onInput={(e) => {
            const message = validate(e.currentTarget);
            if (error) setError(message);
          }}
          onBlur={(e) => {
            if (e.currentTarget.value) setError(validate(e.currentTarget));
          }}
          onInvalid={(e) => setError(validate(e.currentTarget))}
        />
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-controls="new-password"
          disabled={disabled}
          onClick={() => setVisible(!visible)}
          className="absolute inset-y-0 right-0 flex items-center gap-1 rounded-lg px-3 text-sm font-medium text-ink-dim"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      <p id="password-help" className="text-sm text-ink-dim">
        Use 12–200 characters with uppercase and lowercase letters and a number.
      </p>
      {error && (
        <InlineProblem>{error}</InlineProblem>
      )}
    </div>
  );
}
