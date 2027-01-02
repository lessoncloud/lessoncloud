'use client';

import { useState } from 'react';
import { defaults, regionalFormatter, useRegionalSettings } from '../lib/regional-settings';

import { languages, regions } from '../lib/regional-options';
import { RowsSkeleton } from './skeletons';
import { LoadProblem } from './ui/problem';

function names(codes: string[], type: 'language' | 'region') {
  const labels = new Intl.DisplayNames('en', { type });
  return codes.map((code) => [code, labels.of(code) ?? code] as const)
    .sort((a, b) => a[1].localeCompare(b[1], 'en'));
}

const languageOptions = names(languages, 'language');
const regionOptions = names(regions, 'region');

export function RegionalSettingsPanel() {
  const { settings, formatter, save, loading, failed, retry, saving, readOnly } = useRegionalSettings();
  const [draft, setDraft] = useState<typeof defaults | null>(null);
  const [message, setMessage] = useState('');
  if (failed) return (
    <LoadProblem compact title="Your preferences didn’t load" retry={retry} />
  );
  if (loading || !formatter) return <RowsSkeleton label="Loading preferences…" count={3} compact />;
  const current = draft ?? settings;
  const zones = Intl.supportedValuesOf('timeZone')
    .map((zone) => zone === 'Asia/Calcutta' ? 'Asia/Kolkata' : zone)
    .sort();
  if (current.zone && !zones.includes(current.zone)) zones.unshift(current.zone);
  const device = new Intl.DateTimeFormat().resolvedOptions();
  const fields = [
    ['language', 'Formatting language', languageOptions, 'Browser default'],
    ['region', 'Country or region', regionOptions, 'Browser default'],
    ['zone', 'Time zone', zones.map((zone) => [zone, zone.replaceAll('_', ' ')] as const), 'Device · ' + device.timeZone],
    ['date', 'Date format', [['short', 'Numeric'], ['medium', 'Abbreviated month'], ['long', 'Full month']], ''],
    ['clock', 'Time format', [['12', '12-hour'], ['24', '24-hour']], 'Regional default'],
  ] as const;
  return (
    <form className="regional-settings" onSubmit={async (event) => {
      event.preventDefault();
      try {
        await save(current);
        setDraft(null);
        setMessage('Saved to your account.');
      } catch {
        setMessage('Couldn’t save preferences. Please try again.');
      }
    }}>
      <p>Choose how dates and times appear in notifications and lesson history. Your choices sync across devices. Browser and device defaults follow each device.</p>
      {fields.map(([key, label, options, automatic]) => (
        <label key={key}>
          {label}
          <select disabled={saving || readOnly} value={current[key]} onChange={(event) => {
            setDraft({ ...current, [key]: event.target.value });
            setMessage('');
          }}>
            {automatic && <option value="">{automatic}</option>}
            {options.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      ))}
      <output>Preview · <bdi>{regionalFormatter(current).format(new Date())}</bdi></output>
      <div>
        <button type="submit" disabled={!draft || saving || readOnly}>{saving ? 'Saving…' : 'Save changes'}</button>
        <button type="button" disabled={saving || readOnly} onClick={() => { setDraft(defaults); setMessage(''); }}>Restore defaults</button>
        <span role="status">{message}</span>
      </div>
    </form>
  );
}
