'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowUp, ArrowRight, BookOpen, Building2, GraduationCap, Languages, Lock, Plus, Presentation, School, Sparkles, Orbit, PencilLine, ScanEye } from 'lucide-react';
import { MarketHeader, MarketFooter } from './market-shell';
import { LandingHero } from './landing-hero';
import { LandingFilm } from './landing-film';
import './learning-landing.css';

const values = [
  [ScanEye, 'Curiosity comes first', 'Let students turn a model, zoom in and test a prediction before you reveal the answer.'],
  [Languages, 'Teach in familiar words', 'Teach in 13 languages so students can connect what they see with words they know.'],
  [PencilLine, 'Educators have the final say', 'Start with your own materials, edit the AI draft and decide what to share. Lessons start private.'],
] as const;

/** Who LessonCloud is for, each with a lesson request to try. */
const audiences = [
  [School, 'Schools', 'Class 1 to 12, on any board. Short 3D moments that get the whole class predicting and talking.', 'Teach Class 6 why Saturn’s rings seem to disappear. We have 30 minutes.'],
  [Building2, 'Colleges and polytechnics', 'Diploma and undergraduate courses. Take apart an engine, a circuit or a cell in the lab or the lecture.', 'Explain how a four-stroke engine works to 1st year mechanical engineering students, 50 minutes.'],
  [GraduationCap, 'Universities', 'Undergraduate and postgraduate teaching, from first-year anatomy to research seminars, with your own papers and notes.', 'Teach the cardiac cycle to 1st year MBBS students using my lecture notes, 60 minutes.'],
] as const;

export function LearningLanding({ newYear = false }: { newYear?: boolean }) {
  const [prompt, setPrompt] = useState('');
  function start(attach = false) {
    if (attach) sessionStorage.setItem('void-start-attachments', 'true');
    if (prompt.trim()) sessionStorage.setItem('void-start-prompt', prompt.trim());
    location.assign(attach ? '/workspace/lesson-builder?attach=true' : '/workspace/lessons?create=1');
  }
  return (
    <>
    <MarketHeader />
    <main id="main" className="mission-home">
      <LandingHero
        newYear={newYear}
        onPrompt={(text) => {
          setPrompt(text);
          document.getElementById('plan')?.scrollIntoView({ behavior: 'smooth' });
        }}
      />
      <LandingFilm
        onStart={() => {
          document.getElementById('plan')?.scrollIntoView({ behavior: 'smooth' });
          document.getElementById('landing-question')?.focus({ preventScroll: true });
        }}
      />
      <section className="principles" aria-label="Our values">
        {values.map(([Icon,title,body])=>(
          <article key={title}>
            <Icon size={26}/>
            <h2>{title}</h2>
            <p>{body}</p>
          </article>
        ))}
      </section>
      <section className="audiences" id="who" aria-labelledby="who-heading">
        <h2 id="who-heading">For every classroom and lecture hall.</h2>
        <div>
          {audiences.map(([Icon, title, body, example]) => (
            <article key={title}>
              <Icon size={26} />
              <h3>{title}</h3>
              <p>{body}</p>
              <button
                type="button"
                onClick={() => {
                  setPrompt(example);
                  document.getElementById('plan')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Try: “{example}” <ArrowRight size={15} />
              </button>
            </article>
          ))}
        </div>
      </section>
      <section className="workshop" id="how-it-works">
        <div>
          <p className="kicker"><Presentation size={18}/> How it works</p>
          <h2>Start with a question.</h2>
          <p>Why do Saturn’s rings seem to disappear when we look at them edge-on? Ask students to predict what they’d see from above, then compare the two views.</p>
          <ol>
            <li>Describe your class or course, topic and time limit.</li>
            <li>Choose a model and refine the lesson plan.</li>
            <li>Present live or share a link for independent study.</li>
          </ol>
          <a href="https://academy.lessoncloud.app"><BookOpen size={18}/> Learn with LessonCloud Academy <ArrowRight size={16}/></a>
        </div>
        <div id="plan">
          <form
            className="lesson-draft"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <label htmlFor="landing-question">
              <Sparkles size={22} />
              <span>Plan your first lesson</span>
            </label>
            <textarea
              id="landing-question"
              aria-label="What would you like to teach?"
              maxLength={4000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Teach Class 6 why Saturn’s rings seem to disappear, or the cardiac cycle to 1st year MBBS. We have 30 minutes…"
              rows={2}
            />
            <div>
              <button type="button" onClick={() => start(true)} className="learning-attach">
                <span>
                  <Plus size={21} />
                </span>
                Add a model or your notes
              </button>
              <button type="submit" className="learning-submit" aria-label="Start a lesson with AI">
                <ArrowUp size={23} />
              </button>
            </div>
          </form>
          <p><Lock size={15}/> Private until you share it</p>
        </div>
      </section>
      <section className="pioneer-invite">
        <img src="/pioneers/pioneer-banner.webp" alt="" loading="lazy" width="1100" height="733" />
        <div>
          <p className="kicker"><Orbit size={18}/> LessonCloud Pioneers</p>
          <h2>Help shape 3D teaching.</h2>
          <p>Try new tools with your students and tell us what worked, what got in the way and what your class or course needs next.</p>
          <Link href="/pioneers">Explore the program <ArrowRight size={17}/></Link>
        </div>
      </section>
      <section className="join">
        <h2>What will your class explore?</h2>
        <div className="join-actions">
          <Link className="join-contact" href="/contact">Questions? Contact us</Link>
          <Link className="primary" href="/learn/signup">Create a free account <ArrowRight size={18}/></Link>
        </div>
      </section>
    </main>
    <MarketFooter />
    </>
  );
}
