'use client';
/**
 * The eight presentation templates, each shown with a sample lesson. Lessons built as slides use
 * them automatically; the teacher can switch a section's template while presenting.
 */
import { useState } from 'react';
import { Box } from 'lucide-react';
import {
  PRESENTATION_PRINCIPLES,
  PRESENTATION_TEMPLATES,
  scaffoldDeck,
  type DeckSource,
  type PresentationTemplateId,
} from '@lessoncloud/types';
import { LearningLayout } from './learning-ui';
import { PresentationDeck, type DeckPart } from './presentation-deck';

type Sample = DeckSource & { bodies?: string[] };

const SAMPLES: Record<PresentationTemplateId, Sample> = {
  'look-closely': {
    title: 'Layers of the Earth',
    body: 'Earth has four layers\n- The crust is thin, cool rock\n- The mantle is hot, solid rock that creeps slowly\n- The outer core is liquid iron and nickel\n- The inner core is solid iron, as hot as the Sun’s surface',
    parts: ['Crust', 'Mantle', 'Outer core', 'Inner core'],
    bodies: [
      'About 0 to 35 km under land. Every mine and well ever dug stops inside this layer.',
      'About 35 to 2,900 km. Hot, solid rock that creeps a few centimetres a year.',
      'About 2,900 to 5,150 km. Liquid iron and nickel; its movement makes Earth’s magnetic field.',
      'About 5,150 to 6,370 km. Solid iron and nickel, about as hot as the surface of the Sun.',
    ],
  },
  'predict-first': {
    title: 'Gear trains',
    body: 'Gears pass turning on\n- Gears that touch turn opposite ways\n- A small gear driven by a big one turns faster\n- Count the gears to find the last one’s direction',
    parts: ['Gear A', 'Gear B', 'Gear C', 'Gear D'],
    question: {
      question: 'Gear A turns clockwise. Which way does gear D turn?',
      choices: ['Clockwise', 'Anticlockwise', 'It will not turn'],
      answer: 1,
      explanation: 'Each gear turns the next one the opposite way, so A, C turn clockwise and B, D anticlockwise.',
    },
  },
  'side-by-side': {
    title: 'Plant and animal cells',
    body: 'Two kinds of cell\n- Both have a nucleus, mitochondria and a membrane\n- Only plant cells have a wall, chloroplasts and a large vacuole',
    parts: ['Nucleus', 'Mitochondria', 'Cell membrane', 'Cell wall', 'Chloroplasts', 'Large vacuole'],
    bodies: [
      'Both. It holds the instructions for the cell.',
      'Both. They release energy from food.',
      'Both. It controls what goes in and out.',
      'Only the plant cell. A stiff outer layer that holds its shape.',
      'Only the plant cell. They make food using sunlight.',
      'Only the plant cell. A full store of water keeps the plant firm.',
    ],
    question: {
      question: 'Onion skin cells have no green in them. Plant or animal?',
      choices: ['Plant', 'Animal'],
      answer: 0,
      explanation: 'Plant. They have a wall and a large vacuole. Bulbs grow in the dark, so they make no chloroplasts.',
    },
  },
  'take-a-side': {
    title: 'Damming a river',
    body: 'A dam changes a valley\n- Power for the town, with no coal burned\n- Water stored for dry months\n- A village has to move and forest goes under water',
    parts: [],
  },
  'teach-back': {
    title: 'The human eye',
    body: 'How we see\n- The cornea and lens bend light\n- The iris controls how much light enters\n- The retina turns light into signals for the brain',
    parts: ['Cornea', 'Iris and pupil', 'Lens', 'Retina', 'Optic nerve'],
    teachBack: {
      task: 'Each group learns one part of the eye and teaches it to the class using the model.',
      guidance: 'Say what the part is, what it does, and what happens if it stops working.',
    },
    question: {
      question: 'Which part bends light the most?',
      choices: ['Cornea', 'Lens', 'Retina'],
      answer: 0,
      explanation: 'The cornea does about two thirds of the bending. The lens fine-tunes the focus.',
    },
  },
  'find-the-rule': {
    title: 'Volume of a cone',
    body: 'A cone holds one third of a cylinder with the same base and height: V = ⅓ πr²h',
    parts: ['Cone', 'Cylinder'],
    question: {
      question: 'How many cones of water fill a cylinder with the same base and height?',
      choices: ['Two', 'Three', 'Four'],
      answer: 1,
      explanation: 'Three. For a cone 12 cm tall with radius 3 cm: ⅓ × 3.14 × 3² × 12 ≈ 113 cm³.',
    },
  },
  'zoom-in': {
    title: 'Why ice floats',
    body: 'Ice floats because its molecules are held apart in rings with empty space inside, so the same water takes up about 9% more room.',
    parts: ['Oxygen', 'Hydrogen', 'Empty space'],
    bodies: [
      'Red in the model. Each oxygen holds four neighbours in ice.',
      'White in the model. Hydrogen bonds hold the open pattern.',
      'The gaps in the rings make ice less dense than water.',
    ],
  },
  'read-the-evidence': {
    title: 'The Great Bath of Mohenjo-daro',
    body: 'Built about 4,500 years ago\n- Wide steps at both ends\n- A layer of natural tar kept water in\n- A well could fill it and a drain could empty it',
    parts: ['Steps', 'Black tar layer', 'Columns', 'Well', 'Drain'],
    bodies: [
      'Wide steps lead down at both ends.',
      'Natural tar behind the bricks kept water in.',
      'A covered walk ran round the pool.',
      'A well in a side room could fill it.',
      'A large brick drain could empty it.',
    ],
    question: {
      question: 'What was it for?',
      choices: ['Washing', 'A religious ceremony', 'Storing water', 'Swimming for fun'],
      answer: 1,
      explanation: 'Historians still discuss this; many think it was for ritual bathing.',
    },
  },
};

export default function PresentationTemplatesGallery() {
  const [id, setId] = useState<PresentationTemplateId>('look-closely');
  const t = PRESENTATION_TEMPLATES.find((x) => x.id === id)!;
  const sample = SAMPLES[id];
  const deck = scaffoldDeck(id, sample);
  const parts: DeckPart[] = sample.parts.map((label, i) => ({ label, body: sample.bodies?.[i] ?? '' }));
  return (
    <LearningLayout
      title="Presentation templates"
      description="Eight ways to run a class discussion around a 3D model. Lessons made as slides use them automatically."
    >
      <nav className="tpl-tabs" aria-label="Templates">
        {PRESENTATION_TEMPLATES.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === id}
            style={{ ['--t' as string]: x.ground }}
            onClick={() => setId(x.id)}
          >
            {x.name}
            <small>{x.sample}</small>
          </button>
        ))}
      </nav>
      <PresentationDeck
        key={id}
        deck={deck}
        parts={parts}
        title={sample.title}
        model={
          <div className="tpl-model">
            <Box size={34} strokeWidth={1.4} />
            <p>The section’s 3D model stays here while the slides change.</p>
          </div>
        }
      />
      <section className="tpl-about">
        <h2>{t.name}: {t.headline.toLowerCase()}</h2>
        <dl>
          <div>
            <dt>Use it for</dt>
            <dd>{t.useFor}</dd>
          </div>
          <div>
            <dt>The 3D model needs</dt>
            <dd>{t.modelNeeds}</dd>
          </div>
          <div>
            <dt>The photo’s job</dt>
            <dd>{t.photoJob}</dd>
          </div>
          <div>
            <dt>Also suits</dt>
            <dd>{t.alsoSuits}</dd>
          </div>
        </dl>
        <h2>What all eight share</h2>
        <ul>
          {PRESENTATION_PRINCIPLES.map(([a, b]) => (
            <li key={a}>
              <b>{a}</b> {b}
            </li>
          ))}
        </ul>
        <p className="tpl-note">
          When a lesson is made as slides, each hook, explore and teach-back section gets the template
          that suits its subject. While presenting, the template menu in the slide bar switches it.
        </p>
      </section>
    </LearningLayout>
  );
}
