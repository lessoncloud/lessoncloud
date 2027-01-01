'use client';

import { useState } from 'react';
import { Copy, Linkedin, Printer } from 'lucide-react';
import { workshopTitle } from '@/lib/workshop';

export default function Share({ id, url, date }: { id: string; url: string; date: string }) {
  const [message, set] = useState('');
  const [details, show] = useState(false);
  const issuer = 'LessonCloud Academy';
  const month = new Date(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const add = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME', name: workshopTitle, organizationName: issuer,
    issueYear: date.slice(0, 4), issueMonth: String(Number(date.slice(5, 7))), certId: id, certUrl: url,
  });
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      set(label + ' copied');
    } catch { set(value); }
  }
  return (
    <div className="sharing my-6 flex flex-wrap justify-center gap-3">
      <a className="action linkedin" target="_blank" rel="noopener noreferrer"
        href={'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url)}>
        <Linkedin size={18} aria-hidden /> Share on LinkedIn
      </a>
      <a className="action secondary linkedin-outline" target="_blank" rel="noopener noreferrer"
        onClick={() => show(true)} href={'https://www.linkedin.com/profile/add?' + add}>
        <Linkedin size={18} aria-hidden /> Add certification on LinkedIn
      </a>
      <button className="action secondary" onClick={() => copy(url, 'Link')}><Copy size={17}/> Copy public link</button>
      <button className="action secondary" onClick={() => window.print()}><Printer size={17}/> Print or save PDF</button>
      <details open={details} onToggle={e => show(e.currentTarget.open)} className="w-full max-w-2xl text-sm">
        <summary className="cursor-pointer text-center font-semibold text-brand">Certificate details for LinkedIn</summary>
        <p className="my-3">If LinkedIn leaves a field blank, copy its value below.</p>
        {[['Name',workshopTitle],['Issuing organization',issuer],['Issue date',month],['Credential ID',id],['Credential URL',url]].map(([label,value]) =>
          <div key={label} className="flex items-center justify-between gap-3 border-t py-2">
            <div className="min-w-0"><strong>{label}</strong><p className="break-all">{value}</p></div>
            <button className="p-2 text-brand" onClick={() => copy(value!,label!)} aria-label={'Copy ' + label}><Copy size={18}/></button>
          </div>)}
      </details>
      <p role="status" className="w-full break-all text-center">{message}</p>
    </div>
  );
}
