import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { BadgeCheck } from 'lucide-react';
import QRCode from 'qrcode-generator';
import { version, workshopTitle } from '@/lib/workshop';
import { loadCertificate, publicUrl, type Props } from './credential';
import { LoadProblem } from '@/components/feedback';
import Share from './share';
import './certificate.css';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const cert = await loadCertificate(id);
  const url = publicUrl(id);
  const robots = { index: false, follow: false };
  if (typeof cert === 'string') return { title: 'Workshop certificate', robots };
  const title = cert.name + ' · ' + workshopTitle;
  const description = 'Certificate of completion for the two-day educator workshop at LessonCloud Academy.';
  return { title, robots, description, openGraph: {
    title, description, url, type: 'website', siteName: 'LessonCloud Academy',
    images: [{ url: url + '/preview', width: 1200, height: 630, alt: title }],
  } };
}

function Emblem() {
  return <aside className="cert-panel" aria-hidden="true">
    <svg viewBox="0 0 320 640" preserveAspectRatio="xMidYMid slice" className="cert-orbits">
      {Array.from({ length: 27 }, (_, i) =>
        <ellipse key={i} cx="160" cy="320" rx={125 + i * 5} ry="384" fill="none" stroke="#abcaff"
          opacity=".33" strokeWidth=".7" transform={'rotate(' + (i * 3 - 56) + ' 160 320)'} />)}
      {[[68,91],[251,135],[89,528],[223,553],[39,410],[286,248]].map(([x,y],i) =>
        <path key={i} transform={'translate(' + x + ' ' + y + ')'} d="M0 -10 Q1 -1 9 0 Q1 1 0 10 Q-1 1 -9 0 Q-1 -1 0 -10" fill={i%2 ? '#ffd18d' : 'white'} />)}
    </svg>
    <svg viewBox="0 0 240 240" className="cert-seal">
      <defs><path id="sealText" d="M120 120 m-91 0 a91 91 0 1 1 182 0 a91 91 0 1 1 -182 0"/></defs>
      <circle cx="120" cy="120" r="116" fill="#172975" stroke="#ffcd81" strokeWidth="2"/>
      <circle cx="120" cy="120" r="110" fill="none" stroke="#ffcd81" strokeDasharray="1 3" strokeWidth="4"/>
      <circle cx="120" cy="120" r="77" fill="#fffcf5" stroke="#ffcd81" strokeWidth="4"/>
      <text fontFamily="Arial,sans-serif" fill="#ffe1ae" fontWeight="bold" fontSize="12" letterSpacing="2.4">
        <textPath href="#sealText" textAnchor="middle" startOffset="25%">LESSONCLOUD ACADEMY</textPath>
        <textPath href="#sealText" textAnchor="middle" startOffset="75%">✦  WORKSHOP COMPLETION  ✦</textPath>
      </text>
      <image href="/logo/lessoncloud-mark.svg" x="52" y="52" width="136" height="136"/>
    </svg>
  </aside>;
}

export default async function Credential({ params }: Props) {
  const { id } = await params;
  const certificate = await loadCertificate(id);
  if (certificate === 'missing') notFound();
  if (certificate === 'unavailable') return (
    <div className="workshop">
      <LoadProblem title="We couldn’t check this certificate">
        This doesn’t mean anything is wrong with it. Refresh the page in a minute.
      </LoadProblem>
    </div>
  );
  if (certificate === 'withdrawn') return (
    <article className="rounded-2xl border px-4 py-10 text-center">
      <h1 className="text-2xl font-bold">This certificate is no longer valid</h1>
      <p className="mt-3">LessonCloud Academy has withdrawn it. If you think that’s a mistake, write to support@lessoncloud.app.</p>
      <p className="mt-6 break-all font-mono text-xs">{id}</p>
    </article>
  );
  const url = publicUrl(id);
  const date = new Date(certificate.date).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
  const qr = QRCode(0, 'M');
  qr.addData(url);
  qr.make();
  return <>
    <article className="certificate">
      <div className="cert-body">
        <div className="cert-brand"><img src="/logo/lessoncloud-icon.svg" width="38" height="38" alt=""/>
          <span>LessonCloud <b>Academy</b></span>
        </div>
        <h1>Certificate of completion</h1>
        <p className="cert-intro">Presented to</p>
        <p className="cert-name" data-long={certificate.name.length > 28} dir="auto">{certificate.name}</p>
        <p>for completing the two-day educator workshop</p>
        <h2>{workshopTitle}</h2>
        <p className="cert-skills">3D model annotation · Simulation design · Lesson planning · Teaching practice</p>
        <div className="cert-proof">
          <div><span>Completion date</span><strong>{date}</strong><small>Workshop v{version}</small></div>
          <div><span><BadgeCheck size={16}/> Verified credential</span><code>{id}</code>
            <small>Scan to verify at academy.lessoncloud.app</small></div>
          <a href={url} aria-label="Verify certificate"><img src={qr.createDataURL(5,20)} alt="Verification QR code" width="82" height="82"/></a>
        </div>
      </div>
      <Emblem />
    </article>
    <Share id={id} url={url} date={certificate.date} />
  </>;
}
