'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowUp, ArrowUpRight, Boxes, Languages, Lock, Plus, Presentation, Sparkles, Tags } from 'lucide-react';
import { MarketHeader, MarketFooter } from './market-shell';
export function LearningLanding() {
  const [prompt, setPrompt] = useState('');
  function start(attach = false) {
    if (attach) sessionStorage.setItem('void-start-attachments', 'true');
    if (prompt.trim()) sessionStorage.setItem('void-start-prompt', prompt.trim());
    location.assign(attach ? '/workspace/lesson-builder?attach=true' : '/workspace/lessons?create=1');
  }
  return (
    <main id="main" className="learning-site">
      <div className="learning-site-sheet">
        <MarketHeader />
        <section className="learning-site-intro" id="platform">
          <h1>
            Learning,
            <br />
            made tangible. With 3D.
          </h1>
          <div className="learning-site-promise">
            <p>
              Turn any topic into a 3D lesson.
              <br />
              <strong>Models your class can turn, open and explore.</strong>
            </p>
            <Link href="/learn/signup" className="learning-black-button">
              Plan a free lesson
              <ArrowUpRight size={18} />
            </Link>
          </div>
        </section>
        <section
          className="learning-hero-scene"
          aria-label="Plan a lesson"
        >
          <img
            src="/illustrations/learning-world.svg"
            alt="A learner exploring a floating 3D model in a colourful world of shapes"
            width="1440"
            height="520"
          />
          <form
            className="learning-site-composer"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <label htmlFor="landing-question">
              <Sparkles size={22} />
              <span>Tell us the topic and the class. We’ll plan the first draft with you.</span>
            </label>
            <textarea
              id="landing-question"
              aria-label="What would you like to teach?"
              maxLength={4000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A 40-minute lesson on how the heart pumps blood, for Class 8…"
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
        </section>
        <section className="learning-audiences" aria-label="Who LessonCloud is for">
          <span>Made for the classroom</span>
          <span>Teachers</span>
          <span>Schools and colleges</span>
          <span>Tutors</span>
          <span>Curious learners</span>
        </section>
        <section className="learning-showcase" aria-label="What you can make">
          <article className="learning-show learning-show-wide">
            <div>
              <span className="learning-show-tag">
                <Boxes size={15} /> 3D lessons
              </span>
              <h3>A whole lesson around the model, in minutes.</h3>
              <p>
                Pick models from a huge 3D library or upload your own. LessonCloud plans the hook,
                the exploring and the check for understanding, timed to your class.
              </p>
            </div>
            <img src="/banners/banner-3d-lesson.webp" alt="A 3D heart on a lesson card with shapes and a timeline" width="1200" height="800" />
          </article>
          <article className="learning-show">
            <div>
              <span className="learning-show-tag">
                <Tags size={15} /> Labels with AI
              </span>
              <h3>Every part named, with a pin you can tap.</h3>
              <p>Numbered pins and short notes on each part. Check them, edit them, then teach.</p>
            </div>
            <img src="/banners/banner-ai-labels.webp" alt="A microscope with labels pointing to its parts" width="1200" height="800" />
          </article>
          <article className="learning-show">
            <div>
              <span className="learning-show-tag">
                <Languages size={15} /> 13 languages
              </span>
              <h3>Teach in the language your class thinks in.</h3>
              <p>English, Hindi, Odia, Tamil, Bengali, Malay and more, for labels and lessons alike.</p>
            </div>
            <img src="/banners/banner-languages.webp" alt="A globe with speech bubbles beside a blackboard" width="1200" height="800" />
          </article>
        </section>
        <section className="learning-how" id="how-it-works">
          <header>
            <p>From an idea to a class you can present.</p>
            <h2>
              Less time building slides.
              <br />
              More time teaching.
            </h2>
          </header>
          <div className="learning-how-steps">
            <article>
              <span>01</span>
              <h3>Describe your class.</h3>
              <p>
                The topic, who it’s for and how long you have. Add your notes or a chapter if you
                like, and we’ll start from them.
              </p>
            </article>
            <article>
              <span>02</span>
              <h3>Choose the models.</h3>
              <p>
                Pick from thousands of 3D models or bring your own. Review the plan, change any
                section or its time, and nothing is written until you say so.
              </p>
            </article>
            <article>
              <span>03</span>
              <h3>Present it, live.</h3>
              <p>
                Slides sit beside a model you can turn and zoom in front of the class. Ask a
                question, reveal the answer, then move on.
              </p>
            </article>
          </div>
          <ul className="learning-how-facts">
            <li>
              <Presentation size={16} /> Eight slide templates built for teaching
            </li>
            <li>
              <Sparkles size={16} /> AI drafts, and you have the final say
            </li>
            <li>
              <Lock size={16} /> Private until you choose to share
            </li>
          </ul>
        </section>
        <section className="learning-site-choice">
          <div>
            <h2>
              Your next class,
              <br />
              ready before the bell.
            </h2>
            <p>
              Your models and lessons start private. Review every draft, share it with your class
              or your school when it’s ready, and come back to it next year.
            </p>
          </div>
          <div>
            <Link href="/learn/signup" className="learning-black-button">
              Create my free workspace
              <ArrowUpRight size={17} />
            </Link>
          </div>
        </section>
        <MarketFooter />
      </div>
    </main>
  );
}
