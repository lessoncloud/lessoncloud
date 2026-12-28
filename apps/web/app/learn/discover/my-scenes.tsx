'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Boxes, FlaskConical, Sparkles } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { sceneBuilderPath, simulationBuilderPath } from '../../../lib/studio-paths';
import { SceneThumb } from '../../../components/scene-thumb';
import { CoverPicture } from '../../../components/cover-picture';

type Scene = { id: string; title: string; createdAt: string; thumbnail?: string; simulation: boolean };

/** The signed-in author's own saved scenes and simulations. They are private, so the public
 * catalogue below never lists them; this row shows nothing when nobody is signed in. */
export function MyScenes({ query }: { query: string }) {
  const [scenes, setScenes] = useState<Scene[]>();
  const [coverVersion, setCoverVersion] = useState<Record<string, number>>({});
  useEffect(() => {
    let active = true;
    apiFetch<{
      models: {
        id: string;
        title: string;
        createdAt: string;
        metadata: { kind?: string; thumbnail?: unknown; simulation?: unknown };
      }[];
    }>('/learning/library')
      .then(({ models }) => {
        if (!active) return;
        setScenes(
          models
            .filter((m) => m.metadata.kind === 'scene')
            .map((m) => ({
              id: m.id,
              title: m.title,
              createdAt: m.createdAt,
              simulation: m.metadata.simulation === true,
              thumbnail:
                typeof m.metadata.thumbnail === 'string' &&
                /^data:image\/(jpeg|png|webp);base64,/.test(m.metadata.thumbnail)
                  ? m.metadata.thumbnail
                  : undefined,
            })),
        );
      })
      .catch(() => active && setScenes([]));
    return () => {
      active = false;
    };
  }, []);
  if (!scenes) return null;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = scenes.filter((s) => words.every((w) => s.title.toLowerCase().includes(w)));
  if (!scenes.length) return null;
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <section aria-labelledby="my-scenes-title" className="border-b border-hairline py-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="my-scenes-title" className="text-xl font-semibold">
            My Simulations
          </h2>
          <p className="text-sm text-ink-dim">
            Only you can see these. Open one to keep editing or to preview it. They are also in your library folders.
          </p>
        </div>
        <div className="flex gap-2 text-sm font-semibold">
          <Link
            href={simulationBuilderPath}
            className="flex items-center gap-1.5 rounded-xl border border-hairline bg-white px-3 py-2 text-brand hover:border-brand"
          >
            <FlaskConical size={16} /> New simulation
          </Link>
        </div>
      </div>
      {shown.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((s) => (
            <li key={s.id} className="relative min-w-0">
              <Link
                href={`${sceneBuilderPath}?scene=${s.id}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-sm transition motion-safe:hover:-translate-y-1 hover:border-indigo-300 hover:shadow-lg"
              >
                <span className="relative grid aspect-video place-items-center overflow-hidden bg-gradient-to-br from-[#e8efff] to-[#eeeaff] text-brand">
                  <SceneThumb
                    key={coverVersion[s.id] ?? 0}
                    version={coverVersion[s.id]}
                    sceneId={s.id}
                    screenshot={s.thumbnail}
                    className="size-full object-cover"
                    fallback={s.simulation ? <FlaskConical size={36} /> : <Boxes size={36} />}
                  />
                  {s.simulation && (
                    <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-brand shadow-sm">
                      <Sparkles size={12} /> Simulation
                    </span>
                  )}
                </span>
                <span className="flex flex-1 flex-col gap-1 p-4">
                  <strong className="line-clamp-2 font-semibold leading-snug">
                    {s.title || 'Untitled simulation'}
                  </strong>
                  <small className="text-sm text-ink-dim">
                    Saved {date.format(new Date(s.createdAt))}
                  </small>
                </span>
              </Link>
              {s.simulation && (
                <CoverPicture
                  type="scene"
                  id={s.id}
                  compact
                  onChange={() => setCoverVersion((v) => ({ ...v, [s.id]: Date.now() }))}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-dim">None of your scenes match “{query.trim()}”.</p>
      )}
    </section>
  );
}
