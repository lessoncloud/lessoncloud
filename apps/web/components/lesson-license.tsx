'use client';
import {
  LESSON_LICENSE_TERMS,
  type LessonLicense,
  type LessonLicenseType,
} from '@lessoncloud/types';
import { control, Notice } from './learning-ui';
export function LessonLicenseTerms({
  value,
  onChange,
  disabled,
}: {
  value: LessonLicenseType;
  onChange: (value: LessonLicenseType) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3">
      <label className="grid gap-2">
        Digital licence terms
        <select
          className={control}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as LessonLicenseType)}
        >
          <option value="All-Rights-Reserved">Public viewing · all rights reserved</option>
          <option value="CC-BY-4.0">Creative Commons Attribution 4.0</option>
          <option value="CC-BY-SA-4.0">Creative Commons Attribution-ShareAlike 4.0</option>
        </select>
      </label>
      <p className="max-w-prose text-sm text-ink-dim">{LESSON_LICENSE_TERMS[value]}</p>
      <p className="max-w-prose text-sm text-ink-dim">
        Making the lesson public grants these terms at once and records a fingerprint of the
        release. Returning to private removes public access; it cannot erase downloads or withdraw
        reuse rights already granted by Creative Commons.
      </p>
    </div>
  );
}
export function LessonLicenseStatus({ license }: { license?: LessonLicense | null }) {
  if (!license) return null;
  // Releases saved before direct publishing may still carry an in-flight or failed state.
  const failed = license.status === 'failed';
  return (
    <Notice error={failed}>
      <div className="grid gap-2">
        <strong>
          {license.status === 'active'
            ? 'Public licence granted'
            : license.status === 'revoked'
              ? 'Public licence withdrawn'
              : 'Not public · publish again to grant the licence'}
        </strong>
        <span>{license.licenseType}</span>
        {license.authorLabel && <span>Author: {license.authorLabel}</span>}
        {license.error && <span>{license.error}</span>}
        <span className="break-all text-xs">Fingerprint: {license.contentHash}</span>
      </div>
    </Notice>
  );
}
