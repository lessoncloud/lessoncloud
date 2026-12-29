import Link from 'next/link';
import { Compass, Boxes, ClipboardCheck } from 'lucide-react';
import { CERTIFICATION_LEVELS, displayLevelName, modulesForLevel } from '@/lib/catalog';

export function LevelMap({ guides = false }: { guides?: boolean }) {
  return (
    <ol className="road grid gap-6 rounded-surface bg-surface p-6 md:grid-cols-3">
      {CERTIFICATION_LEVELS.map((level,i)=>{
        const Icon = [Compass, Boxes, ClipboardCheck][i] ?? Compass;
        return (
          <li key={level.id}>
            <Link className="group block" href={`/${guides?'docs':'paths'}/${level.id}`}>
              <span className="symbol"><Icon/></span>
              <p className="eyebrow my-3">{modulesForLevel(level.id).length} modules</p>
              <h3 className="font-bold group-hover:text-brand">{displayLevelName(level)} →</h3>
              <p className="mt-2 text-sm leading-6 text-ink-dim">{level.summary}</p>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
