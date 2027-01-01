import { ImageResponse } from 'next/og';
import { workshopTitle } from '@/lib/workshop';
import { loadCertificate, type Props } from '../credential';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  const cert = await loadCertificate(id);
  if (typeof cert === 'string') return new Response(null, {
    status: cert === 'unavailable' ? 503 : 404, headers: { 'Cache-Control': 'no-store' },
  });
  const size = cert.name.length > 60 ? 34 : cert.name.length > 28 ? 46 : 74;
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', background: '#fffdf8', color: '#162146' }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: 860, padding: 64, justifyContent: 'center' }}>
        <div style={{ display: 'flex', fontSize: 34 }}>LessonCloud <span style={{ marginLeft: 10, color: '#4338ca' }}>Academy</span></div>
        <div style={{ marginTop: 50, fontSize: 20, letterSpacing: 4, color: '#4338ca' }}>CERTIFICATE OF COMPLETION</div>
        <div style={{ fontSize: size, marginTop: 20, lineHeight: 1.12, wordBreak: 'break-word' }}>{cert.name}</div>
        <div style={{ marginTop: 28, fontSize: 42, color: '#4338ca' }}>{workshopTitle}</div>
        <div style={{ fontSize: 24, marginTop: 24 }}>{'Educator workshop · ' + cert.date}</div>
      </div>
      <svg width="340" height="630" viewBox="0 0 340 630">
        <rect width="340" height="630" fill="#233498"/>
        {Array.from({length: 24}, (_, i) => <ellipse key={i} cx="170" cy="315" rx="165" ry="390"
          transform={'rotate(' + (i*4-55) + ' 170 315)'} fill="none" stroke="#6779cf" strokeWidth="1" />)}
        <circle cx="170" cy="315" r="134" fill="#172975" stroke="#ffcd81" strokeWidth="4"/>
        <circle cx="170" cy="315" r="112" fill="#fffdf8" stroke="#ffcd81" strokeWidth="4"/>
        <ellipse cx="170" cy="315" rx="86" ry="31" transform="rotate(-24 170 315)" stroke="#152046" fill="none" strokeWidth="11"/>
        <circle cx="170" cy="315" r="49" fill="#2563eb"/>
        <path d="M84 315 A86 31 0 0 0 256 315" transform="rotate(-24 170 315)" stroke="#152046" fill="none" strokeWidth="11"/>
        <circle cx="223" cy="320" r="15" fill="#f97316"/>
      </svg>
    </div>, {width: 1200, height: 630, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }},
  );
}
