import { notFound } from 'next/navigation';
import { Award, BadgeCheck } from 'lucide-react';
import { LESSONCLOUD_ORIGIN } from '@/lib/catalog';
import { pathway, version, workshopTitle } from '@/lib/workshop';
import Share from './share';
export const metadata = { title: 'Workshop certificate', robots: { index: false, follow: false } };
export default async function Credential({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) notFound();
  const response = await fetch(LESSONCLOUD_ORIGIN + '/api/v1/academy/credentials/' + id, {
    cache: 'no-store',
  }).catch(() => null);
  if (response?.status === 404) notFound();
  if (!response?.ok)
    return <p>Certificate verification is temporarily unavailable. Please try again later.</p>;
  const certificate = await response.json();
  if (certificate.withdrawn)
    return (
      <article className="rounded-2xl border px-4 py-10 text-center">
        <h1 className="text-2xl font-bold">This certificate is no longer valid</h1>
        <p className="mt-3">LessonCloud Academy has withdrawn it. If you think that’s a mistake, write to support@lessoncloud.app.</p>
        <p className="mt-6 break-all font-mono text-xs">{id}</p>
      </article>
    );
  if (certificate.pathway !== pathway) notFound();
  return (
    <>
      <style>
        {
          '@media print{@page{size:landscape;margin:10mm}header,footer,.skip-link,.sharing{display:none!important}main#main{padding:0}}'
        }
      </style>
      <article className="rounded-2xl border-4 border-double border-brand bg-gradient-to-br from-white via-white to-indigo-50 px-4 py-10 text-center">
        <Award className="mx-auto text-brand" size={58} />
        <p className="my-4 text-xl font-bold">LessonCloud Academy</p>
        <h1 className="eyebrow">Certificate of completion</h1>
        <p className="my-6 break-words text-4xl font-bold sm:text-6xl">{certificate.name}</p>
        <p>completed the two-day educator workshop</p>
        <h2 className="my-3 text-3xl font-bold text-brand">{workshopTitle}</h2>
        <p>3D model annotation · Simulation design · Lesson planning · Teaching practice</p>
        <p className="mt-8 flex justify-center gap-2">
          <BadgeCheck /> Verified · {certificate.date} · {version}
        </p>
        <p className="mt-2 break-all font-mono text-xs">{id}</p>
      </article>
      <Share />
    </>
  );
}
