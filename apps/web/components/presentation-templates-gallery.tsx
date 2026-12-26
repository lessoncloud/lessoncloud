'use client';
/**
 * The presentation templates, each shown with a sample lesson. Lessons built as slides use
 * them automatically; the teacher can switch a section's template while presenting.
 */
import { useState } from 'react';
import { SampleFigure } from './presentation-sample-figure';
import {
  PRESENTATION_PRINCIPLES,
  PRESENTATION_TEMPLATES,
  enrichDeck,
  scaffoldDeck,
  type DeckSource,
  type PresentationTemplateId,
} from '@lessoncloud/types';
import { LearningLayout } from './learning-ui';
import { PresentationDeck, type DeckPart } from './presentation-deck';

/** `extras[i]`: the rich cards Leo would add to slide i. */
type Sample = DeckSource & { bodies?: string[]; extras?: unknown[][] };

const SAMPLES: Record<PresentationTemplateId, Sample> = {
  freeform: {
    title: 'How a fish moves',
    body: 'A fish pushes water backwards to move forwards.\nThe tail supplies thrust.\nThe paired fins help steer.',
    parts: ['Tail fin', 'Pectoral fin'],
    bodies: ['Pushes water backwards.', 'Helps control direction.'],
  },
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
    extras: [
      [
        {
          kind: 'mystery',
          text: 'In 1970, scientists in Russia began drilling the deepest hole on Earth. After 20 years they stopped, about 12 km down. Why couldn’t they go further?',
          answer: 'The rock was about 180 °C and soft enough to close the hole, and they had barely gone a third of the way through the crust there.',
        },
      ],
      [{ kind: 'analogy', text: 'Think of a boiled egg: a thin shell, a thick white and a yolk at the centre.' }],
      [
        { kind: 'bignumber', value: '6,370 km', label: 'from your feet to the centre of the Earth' },
        { kind: 'myth', myth: 'The centre of the Earth is a sea of hot lava.', truth: 'The inner core is solid iron and nickel. The pressure is so great that it stays solid despite the heat.' },
      ],
      [
        {
          kind: 'truefalse',
          items: [
            { text: 'The crust is the thickest layer.', answer: false, why: 'It is the thinnest: at most about 70 km.' },
            { text: 'The outer core is liquid.', answer: true, why: 'Liquid iron and nickel, and its flow makes Earth’s magnetic field.' },
            { text: 'People have dug through the crust.', answer: false, why: 'The deepest hole is about 12 km, still inside the crust.' },
          ],
        },
      ],
    ],
  },
  'predict-first': {
    title: 'Gear trains',
    body: 'Gears transmit rotation\n- Gears that touch turn opposite ways\n- A small gear driven by a big one turns faster\n- Count the gears to find the last one’s direction',
    parts: ['Gear A', 'Gear B', 'Gear C', 'Gear D'],
    question: {
      question: 'Gear A turns clockwise. Which way does gear D turn?',
      choices: ['Clockwise', 'Anticlockwise', 'It will not turn'],
      answer: 1,
      explanation: 'Each gear turns the next one the opposite way, so A, C turn clockwise and B, D anticlockwise.',
    },
    extras: [
      [
        {
          kind: 'mystery',
          text: 'A clockmaker joins four gears in a row and turns the first one clockwise. Her apprentice bets the last one turns the same way. Who wins the bet?',
        },
      ],
      [{ kind: 'example', text: 'Wall clocks, bicycles and mixer grinders all pass turning along with gears.' }],
      [{ kind: 'steps', items: ['Gear A turns clockwise', 'Gear B turns anticlockwise', 'Gear C turns clockwise', 'Gear D turns anticlockwise'] }],
      [
        { kind: 'myth', myth: 'A bigger gear always turns faster.', truth: 'When a big gear drives a small one, the small one turns faster and the big one turns slower.' },
        { kind: 'example', text: 'On a bicycle, the big front gear drives a small back gear, so the wheel turns faster than your pedals.' },
      ],
    ],
  },
  'side-by-side': {
    title: 'Plant and animal cells',
    body: 'Two kinds of cell\n- Both have a nucleus, mitochondria and a membrane\n- Typical leaf cells have a wall, chloroplasts and a large central vacuole',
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
    extras: [
      [{ kind: 'terms', items: [{ term: 'Cell', meaning: 'The smallest living unit of a living thing' }, { term: 'Organelle', meaning: 'A tiny part inside a cell with one job' }] }],
      [{ kind: 'fact', text: 'Robert Hooke named cells in 1665 after looking at cork. He saw only empty walls, because cork cells are dead.' }],
      [
        { kind: 'analogy', text: 'A plant cell is like a water-filled bag inside a cardboard box: the box keeps it firm.' },
        { kind: 'myth', myth: 'Plant cells have chloroplasts, so they have no mitochondria.', truth: 'Plant cells have both: chloroplasts make food, and mitochondria release energy from it.' },
      ],
    ],
  },
  'take-a-side': {
    title: 'Damming a river',
    body: 'A dam changes a valley\n- Power for the town, with no coal burned\n- Water stored for dry months\n- A village has to move and forest goes under water',
    parts: [],
    extras: [
      [{ kind: 'terms', items: [{ term: 'Reservoir', meaning: 'The lake that forms behind a dam' }, { term: 'Hydropower', meaning: 'Electricity made from falling water' }] }],
      [{ kind: 'steps', items: ['Water is held back behind the dam', 'It falls through large pipes', 'It spins turbines', 'Generators turn that into electricity'] }],
      [{ kind: 'fact', text: 'The Sardar Sarovar Dam on the Narmada is one of India’s largest. The Narmada Bachao Andolan campaigned for the people it displaced.' }],
    ],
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
      question: 'Which part of the eye bends incoming light the most?',
      choices: ['Cornea', 'Lens', 'Retina'],
      answer: 0,
      explanation: 'The cornea does about two thirds of the bending. The lens fine-tunes the focus.',
    },
    extras: [
      [{ kind: 'terms', items: [{ term: 'Pupil', meaning: 'The opening that lets light in' }, { term: 'Lens', meaning: 'The clear part that focuses light' }, { term: 'Retina', meaning: 'The light-sensitive layer at the back of the eye' }] }],
      [{ kind: 'analogy', text: 'The eye works like a camera: the iris sets how much light enters, and the retina records the picture.' }],
      [
        { kind: 'fact', text: 'The picture on your retina is upside down. Your brain turns it the right way up.' },
        { kind: 'myth', myth: 'Reading in dim light damages your eyes for ever.', truth: 'It can tire your eyes and give you a headache, but it does not cause lasting damage.' },
      ],
    ],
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
    extras: [
      [{ kind: 'terms', items: [{ term: 'Volume', meaning: 'How much space a shape takes up' }, { term: 'Radius', meaning: 'From the centre of a circle to its edge' }] }],
      [{ kind: 'steps', items: ['Fill the cone with water', 'Pour it into the cylinder', 'Repeat until the cylinder is full', 'Count the cones'] }],
      [{ kind: 'example', text: 'Ice-cream cones, funnels and a sharpened pencil tip are all cones.' }],
      [{ kind: 'fact', text: 'The Greek mathematician Eudoxus proved this one-third rule about 2,400 years ago.' }],
    ],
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
    extras: [
      [{ kind: 'example', text: 'Ice cubes float in a glass of water, and ponds freeze from the top down.' }],
      [{ kind: 'terms', items: [{ term: 'Molecule', meaning: 'The smallest bit of a substance, like water' }, { term: 'Density', meaning: 'How much mass is packed into a space' }] }],
      [
        { kind: 'analogy', text: 'Like children holding hands in rings: they take up more room than a crowd standing close.' },
        { kind: 'myth', myth: 'Ice floats because of the air bubbles trapped inside it.', truth: 'Even perfectly clear ice floats: its molecules are held further apart than in liquid water.' },
      ],
      [{ kind: 'fact', text: 'If ice sank, lakes would freeze from the bottom up, and fish could not survive the winter.' }],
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
    extras: [
      [{ kind: 'terms', items: [{ term: 'Archaeologist', meaning: 'Someone who studies the past from what people left' }, { term: 'Source', meaning: 'Anything that tells us about the past' }] }],
      [{ kind: 'fact', text: 'The bath is about 12 m long, 7 m wide and 2.4 m deep, made of fired bricks sealed with tar.' }],
      [],
      [{ kind: 'example', text: 'Archaeologists still dig at Harappan sites today, such as Dholavira in Gujarat and Rakhigarhi in Haryana.' }],
    ],
  },
};

export default function PresentationTemplatesGallery() {
  const [id, setId] = useState<PresentationTemplateId>('freeform');
  const t = PRESENTATION_TEMPLATES.find((x) => x.id === id)!;
  const sample = SAMPLES[id];
  const base = scaffoldDeck(id, sample);
  // The sample diagram takes the same space as the live model. Keep it visible for predictions.
  base.slides[0]!.scene = 'split';
  const deck = enrichDeck(base, sample.extras ?? []);
  const parts: DeckPart[] = sample.parts.map((label, i) => ({ label, body: sample.bodies?.[i] ?? '' }));
  return (
    <LearningLayout
      title="Presentation templates"
      description="Choose what students will do. Try the slides with a sample lesson."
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
            <small>{x.steps.length ? x.steps[0] + ' → ' + x.steps.at(-1) : 'Explore → Transfer'}</small>
          </button>
        ))}
      </nav>
      <div className="template-preview">
        <header>
          <div>
            <p>{t.sample} · {sample.title}</p>
            <h2>{t.headline}</h2>
          </div>
          <span>{deck.slides.length} slides</span>
        </header>
        <PresentationDeck key={id} deck={deck} parts={parts} model={<SampleFigure id={id} />} />
      </div>
      <section className="tpl-about">
        <h2>Planning with {t.name}</h2>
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
        <h2>Design principles</h2>
        <ul>
          {PRESENTATION_PRINCIPLES.map(([a, b]) => (
            <li key={a}>
              <b>{a}</b> {b}
            </li>
          ))}
        </ul>
        <p className="tpl-note">
          When a lesson is made as slides, each hook, explore and teach-back section gets the template
          that fits its teaching purpose. While presenting, the template menu in the slide bar switches it.
        </p>
      </section>
    </LearningLayout>
  );
}
