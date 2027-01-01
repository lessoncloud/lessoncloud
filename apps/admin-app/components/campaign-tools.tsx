'use client';

import QRCode from 'qrcode-generator';
import { useState } from 'react';
import { destinations, fields } from '@lessoncloud/db/campaign';
import { createCampaign } from '@/server/campaign-actions';

const hints = { campaign: 'teacher_training', source: 'workshop', medium: 'qr', term: 'science', content: 'poster_a' };

export function CampaignForm() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={async e => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMessage('');
    try {
      const result = await createCampaign(Object.fromEntries(new FormData(form)));
      setMessage(result.ok ? 'Link created. Copy it or get the QR code below.' : result.error);
      if (result.ok) form.reset();
    } catch { setMessage('Could not confirm creation. Check the list before retrying.'); }
    finally { setBusy(false); }
  }}>
    <label>Landing page<select className="field" name="path">
      {destinations.map(path => <option key={path} value={path}>{path === '/' ? 'Home' : path.slice(1)}</option>)}
    </select></label>
    {fields.map(field => {
      const optional = field === 'content' || field === 'term';
      return <label key={field}>{field[0]?.toUpperCase()}{field.slice(1)}{optional && ' (optional)'}
        <input className="field" name={field} required={!optional} maxLength={48}
          pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{0,47}" placeholder={hints[field]}
          title="Start with a letter or digit. Use letters, digits, underscores and hyphens." />
      </label>;
    })}
    <div className="sm:col-span-2 lg:col-span-3">
      <p className="text-sm text-ink-dim mb-3">Use public labels only. Tags are lowercase and stay in the admin log. Never enter personal details.</p>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create campaign link'}</button>
      <span className="ml-3 text-sm" role="status">{message}</span>
    </div>
  </form>;
}

export function LinkTools({ url, campaign }: { url: string; campaign: string }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  return <div className="min-w-40">
    <div className="flex gap-3">
      <button className="link" onClick={async () => {
        try { await navigator.clipboard.writeText(url); setCopied(true); }
        catch { setManual(true); }
      }}>{copied ? 'Copied' : 'Copy link'}</button>
      <button className="link" aria-expanded={!!qr} onClick={() => {
        if (qr) return setQr('');
        const code = QRCode(0, 'M');
        code.addData(url);
        code.make();
        setQr('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(code.createSvgTag(6, 24)));
      }}>{qr ? 'Hide QR' : 'QR code'}</button>
    </div>
    {manual && <input aria-label="Campaign link" className="field" value={url} readOnly onFocus={e => e.target.select()} />}
    {qr && <a className="link block mt-2" href={qr} download={campaign + '.svg'}>
      <img alt={'QR code for ' + campaign} width={200} height={200} src={qr} />Download SVG
    </a>}
  </div>;
}
