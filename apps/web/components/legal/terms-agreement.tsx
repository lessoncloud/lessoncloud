'use client';
import Link from 'next/link';
import { TERMS_VERSION } from '../../lib/legal';

/**
 * Sign-up's "I accept the Terms of Service and Privacy Policy". It submits `termsVersion` with the form,
 * and `required` stops the form until it is ticked; the server refuses sign-up without it.
 */
export function TermsAgreement({ disabled }: { disabled?: boolean }) {
  return (
    <label className="terms-agreement">
      <input type="checkbox" name="termsVersion" value={TERMS_VERSION} required disabled={disabled} />
      <span>
        I accept the{' '}
        <Link href="/terms" target="_blank">
          Terms of Service
        </Link>{' '}
        and{' '}
        <Link href="/privacy" target="_blank">
          Privacy Policy
        </Link>
        .
      </span>
    </label>
  );
}
