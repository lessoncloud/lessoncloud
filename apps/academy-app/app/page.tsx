import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BookOpen, GraduationCap, Presentation, School, Sprout, Target } from 'lucide-react';
import { Earth } from '@/components/earth';
import { LevelMap } from '@/components/level-map';

const starts = [
  [Sprout, 'New to 3D', 'Plan your first ten minutes with a 3D model.', '/docs/level-1'],
  [Presentation, 'Teaching with 3D', 'Choose a model and present it to your class.', '/paths/level-2'],
  [School, 'College and university', 'Turn a lecture, lab or seminar into a 3D activity.', '/docs/higher-education'],
  [GraduationCap, 'Studying a lesson', 'Join with a link or code from your instructor.', '/docs/study-a-lesson'],
] as const;

export default function AcademyHomePage() {
  return (
    <div className="space-y-12">
      <Link href="/workshops" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-indigo-950 px-6 py-4 text-white">
        <span className="flex items-center gap-3"><Presentation size={22}/> Creating on LessonCloud · Two-day workshop</span>
        <span className="flex items-center gap-2 text-sm font-bold">Enter workshop code <ArrowRight size={17}/></span>
      </Link>
      <section className="mission">
        <div>
          <p className="eyebrow"><Target size={17}/> Our mission</p>
          <h1>3D in Every <span className="block text-brand">Classroom</span></h1>
          <p className="mt-5 max-w-md text-lg leading-8 text-ink-dim">
            From school classrooms to university labs, learn to turn a 3D model into a lesson students can explore.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/docs/getting-started" className="action">Get started <ArrowRight size={17}/></Link>
            <Link href="/docs" className="action secondary"><BookOpen size={17}/> Handbook</Link>
          </div>
        </div>
        <Earth/>
      </section>
      <section>
        <h2 className="text-2xl">Choose where to start</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {starts.map(([Icon,title,description,href])=>(
            <Link key={href} href={href} className="entry rounded-surface border border-hairline p-6">
              <div className="flex justify-between"><span className="symbol"><Icon/></span><ArrowUpRight size={19}/></div>
              <h3 className="mb-2 mt-5 text-lg font-bold">{title}</h3>
              <p className="text-sm leading-6 text-ink-dim">{description}</p>
            </Link>
          ))}
        </div>
      </section>
      <section>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-2xl">Learning path</h2>
          <Link href="/paths" className="text-sm font-semibold text-brand">All modules →</Link>
        </div>
        <LevelMap/>
      </section>
    </div>
  );
}
