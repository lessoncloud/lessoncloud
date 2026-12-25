import { z } from 'zod';

/**
 * Classroom presentation templates. Each one is a short slide deck built around one way of
 * discussing, with the section's 3D model staying on screen while the slides change around it.
 * The teacher counts hands, runs timers and types what students say: no student devices.
 *
 * A lesson section stores its deck as `slides` (see lesson-plan.ts). `scaffoldDeck` builds a
 * complete deck from the section alone, so a lesson always has usable slides; the lesson writer
 * then asks the AI to reword them for the topic.
 */
export const presentationTemplateIds = [
  'freeform',
  'look-closely',
  'predict-first',
  'side-by-side',
  'take-a-side',
  'teach-back',
  'find-the-rule',
  'zoom-in',
  'read-the-evidence',
] as const;
export type PresentationTemplateId = (typeof presentationTemplateIds)[number];

export type PresentationTemplate = {
  id: PresentationTemplateId;
  name: string;
  /** The subject the sample is from; any subject can use it. */
  sample: string;
  /** One line: what the class does. */
  headline: string;
  useFor: string;
  modelNeeds: string;
  photoJob: string;
  alsoSuits: string;
  /** Flat ground colour behind the slide, and an optional second half for comparisons. */
  ground: string;
  split?: string;
  steps: string[];
};

export const PRESENTATION_TEMPLATES: readonly PresentationTemplate[] = [
  {
    id: 'freeform',
    name: 'Freeform 3D',
    sample: 'Biology',
    headline: 'Follow a detail, connect ideas or try a different explanation',
    useFor: 'Let the topic and student questions guide the discussion.',
    modelNeeds: 'A model students can inspect from different angles, when available.',
    photoJob: 'Only add evidence the model cannot show.',
    alsoSuits: 'Anatomy, design, structures and systems',
    ground: '#ffffff',
    steps: [],
  },
  {
    id: 'look-closely',
    name: 'Look closely',
    sample: 'Geography',
    headline: 'The class looks in silence before anyone explains',
    useFor: 'Opening a new topic. Every student has something to say, because noticing has no wrong answer.',
    modelNeeds: 'One object that opens, peels or comes apart. Two to six named parts.',
    photoJob: 'A clue from the real world that the model alone cannot give.',
    alsoSuits: 'The heart, a volcano, a flower, a car engine',
    ground: '#ffffff',
    steps: ['Look', 'Wonder', 'Explain', 'Decide'],
  },
  {
    id: 'predict-first',
    name: 'Predict first',
    sample: 'Physics',
    headline: 'The class commits to an answer, then the model settles it',
    useFor: 'Ideas students often get wrong. A counted guess makes them care about the result.',
    modelNeeds: 'A model that can run: turn, fall, flow, switch on. The result must be easy to see.',
    photoJob: 'The same idea at work outside the classroom.',
    alsoSuits: 'Circuits, levers, sinking and floating, shadows',
    ground: '#ffd84f',
    steps: ['Predict', 'Persuade', 'Run', 'Explain'],
  },
  {
    id: 'side-by-side',
    name: 'Side by side',
    sample: 'Biology',
    headline: 'Two things side by side, so differences stand out',
    useFor: 'Pairs that students mix up. Comparing gives more to discuss than one model alone.',
    modelNeeds: 'Two models at the same scale, or one model with parts to compare.',
    photoJob: 'A mystery case to sort.',
    alsoSuits: 'Artery and vein, monocot and dicot, two shapes',
    ground: '#c9efd6',
    split: '#ffd3cd',
    steps: ['Look', 'Sort', 'Discuss', 'Decide'],
  },
  {
    id: 'take-a-side',
    name: 'Take a side',
    sample: 'Social science',
    headline: 'Vote, hear the evidence, vote again',
    useFor: 'Questions with no single right answer. The second vote shows whether talk changed minds.',
    modelNeeds: 'A scene that changes when the class acts, with places to pin evidence for each side.',
    photoJob: 'A real case where this happened.',
    alsoSuits: 'Deforestation, a new highway, nuclear power, city growth',
    ground: '#cbe6fb',
    steps: ['Claim', 'Evidence', 'Real case', 'Vote again'],
  },
  {
    id: 'teach-back',
    name: 'Teach back',
    sample: 'Human body',
    headline: 'Each group learns one part, then teaches it to the class',
    useFor: 'Flipped lessons. Students prepare, teach with the model, then take questions.',
    modelNeeds: 'Labels that switch off, and one clear part for each group.',
    photoJob: 'What the part looks like in life.',
    alsoSuits: 'Digestion, the water cycle, parts of a flower, a computer',
    ground: '#ddd8ff',
    steps: ['Prepare', 'Teach', 'Question', 'Check'],
  },
  {
    id: 'find-the-rule',
    name: 'Find the rule',
    sample: 'Maths',
    headline: 'The class discovers the formula instead of copying it',
    useFor: 'Formulas and patterns. Students estimate, measure, then write the rule in their own words.',
    modelNeeds: 'Shapes that can be filled, cut, unfolded or stacked, one step per tap.',
    photoJob: 'A real object to use the rule on.',
    alsoSuits: 'Area of a circle, nets of solids, Pythagoras, symmetry',
    ground: '#ffc9b3',
    steps: ['Estimate', 'Measure', 'Rule', 'Use it'],
  },
  {
    id: 'zoom-in',
    name: 'Zoom in',
    sample: 'Chemistry',
    headline: 'A photo of the real thing, then the particles that explain it',
    useFor: 'Anything too small to see. Students explain the photo using the particles.',
    modelNeeds: 'The same particles in two states, so the class can switch and compare.',
    photoJob: 'It leads. The lesson opens and closes on what students can see for themselves.',
    alsoSuits: 'Rusting, dissolving salt, metals bending, soap',
    ground: '#c4eef0',
    steps: ['See', 'Zoom', 'Explain', 'What if'],
  },
  {
    id: 'read-the-evidence',
    name: 'Read the evidence',
    sample: 'History',
    headline: 'Students work like historians, from object to claim',
    useFor: 'Places and objects from the past. Students separate what they see from what they guess.',
    modelNeeds: 'A building or object to walk around, with details that count as evidence.',
    photoJob: 'A second source to weigh against the first.',
    alsoSuits: 'Ashokan pillars, a fort, a coin, the Rosetta Stone',
    ground: '#f4dfb4',
    steps: ['Observe', 'Inspect', 'Claim', 'Doubt'],
  },
];

export function presentationTemplate(id: string | undefined): PresentationTemplate {
  return PRESENTATION_TEMPLATES.find((t) => t.id === id) ?? PRESENTATION_TEMPLATES[0]!;
}

/** What every template shares, for the gallery and the docs. */
export const PRESENTATION_PRINCIPLES = [
  ['One idea at a time.', 'Use a short explanation, a demonstration or a question. Pause where the idea changes.'],
  ['Give the model a purpose.', 'Point to the detail that helps students reason. Leave space around it.'],
  ['Invite alternatives.', 'Ask what else could fit the evidence or what the model leaves out.'],
  ['No devices required.', 'Students can sketch, write, talk in pairs or share with the class.'],
  ['Credits stay on the photo.', 'Name and licence show on every slide that uses one.'],
] as const;

const text = (max: number) => z.string().trim().min(1).max(max);

export const slideBlockSchema = z.discriminatedUnion('kind', [
  /** A countdown the teacher starts and pauses. */
  z.object({ kind: z.literal('timer'), seconds: z.number().int().min(10).max(900) }).strict(),
  /** Hand counts for each option; `answer` stays hidden until the teacher reveals it. */
  z
    .object({
      kind: z.literal('vote'),
      id: z.string().regex(/^[a-z0-9_-]{1,20}$/),
      options: z.array(text(80)).min(2).max(6),
      answer: z.number().int().min(0).max(5).optional(),
      /** Shows the counts of an earlier vote beside this one ("vote again"). */
      compareWith: z.string().regex(/^[a-z0-9_-]{1,20}$/).optional(),
    })
    .strict(),
  /** Two columns the teacher fills with what students say. */
  z.object({ kind: z.literal('board'), left: text(40), right: text(40) }).strict(),
  /** A hidden answer behind a button. */
  z.object({ kind: z.literal('reveal'), label: text(40), answer: text(600) }).strict(),
  /** The model's labelled parts, one shown at a time, with its text from the 3D labels. */
  z
    .object({
      kind: z.literal('parts'),
      prompt: z.string().trim().max(160).default(''),
      /** Guess the part: its description shows first, and the class names it before the reveal. */
      quiz: z.boolean().optional(),
    })
    .strict(),
  /** Short prompts or questions, as a list. */
  z.object({ kind: z.literal('list'), items: z.array(text(200)).min(1).max(6) }).strict(),
  /** A photo with its credit, which always stays on screen. */
  z
    .object({
      kind: z.literal('photo'),
      url: z.string().url().max(1000).regex(/^https:\/\//),
      alt: text(200),
      credit: text(200),
    })
    .strict(),
  // Rich content Leo writes for the topic. Each is a card beside the slide's activity.
  /** A surprising, true fact ("Did you know?"). */
  z.object({ kind: z.literal('fact'), text: text(280) }).strict(),
  /** An everyday comparison ("Think of it like…"). */
  z.object({ kind: z.literal('analogy'), text: text(280) }).strict(),
  /** Where students meet this in daily life ("In real life"). */
  z.object({ kind: z.literal('example'), text: text(280) }).strict(),
  /** A common wrong idea and the truth, shown as a card the teacher flips. */
  z.object({ kind: z.literal('myth'), myth: text(200), truth: text(300) }).strict(),
  /** Key words with short meanings; the teacher opens each one. */
  z
    .object({
      kind: z.literal('terms'),
      items: z.array(z.object({ term: text(40), meaning: text(160) }).strict()).min(1).max(4),
    })
    .strict(),
  /** A process in order, revealed one step at a time. */
  z.object({ kind: z.literal('steps'), items: z.array(text(120)).min(2).max(5) }).strict(),
  /** A story or puzzle that opens the section; the lesson solves it. `answer` stays hidden. */
  z.object({ kind: z.literal('mystery'), text: text(280), answer: text(300).optional() }).strict(),
  /** Quick-fire statements: the class shows thumbs up or down, then the teacher reveals each. */
  z
    .object({
      kind: z.literal('truefalse'),
      items: z
        .array(z.object({ text: text(140), answer: z.boolean(), why: text(200).optional() }).strict())
        .min(1)
        .max(5),
    })
    .strict(),
  /** One striking number, shown huge ("1,00,000 km of blood vessels"). */
  z.object({ kind: z.literal('bignumber'), value: text(16), label: text(120) }).strict(),
]);
export type SlideBlock = z.infer<typeof slideBlockSchema>;

/**
 * How a slide is laid out. Slides vary so the class never sees the same screen twice in a row:
 * - stage: the 3D model fills the screen with one big question over it;
 * - split: words on one side, the model on the other;
 * - spotlight: one huge idea, number or card in the middle; the model waits small in a corner;
 * - mystery: a dark, story-like opener with a puzzle the lesson will solve;
 * - game: the whole screen is a class game (vote, true or false, guess the part).
 */
export const slideScenes = ['stage', 'split', 'spotlight', 'mystery', 'game'] as const;
export type SlideScene = (typeof slideScenes)[number];

export const slideSchema = z
  .object({
    /** The step's short name, shown in the step bar ("Look", "Predict"). */
    step: text(24),
    /** The one question on the slide, in large type. */
    question: text(200),
    text: z.string().trim().max(400).default(''),
    /** What the teacher says or does here. Shown only in Teacher note. */
    say: z.string().trim().max(400).default(''),
    blocks: z.array(slideBlockSchema).max(6).default([]),
    /** The layout; when absent it is chosen from what the slide holds (see `sceneFor`). */
    scene: z.enum(slideScenes).optional(),
    /** Simple author-controlled typography settings, also used by the classroom player. */
    textSize: z.enum(['regular', 'large']).optional(),
    alignment: z.enum(['left', 'center']).optional(),
  })
  .strict();
export type Slide = z.infer<typeof slideSchema>;

/** The layout a slide uses: its own `scene`, or one that fits what it holds and where it sits. */
export function sceneFor(slide: Slide, index: number): SlideScene {
  if (slide.scene) return slide.scene;
  const kinds = new Set(slide.blocks.map((b) => b.kind));
  if (kinds.has('mystery')) return 'mystery';
  if (kinds.has('truefalse') || kinds.has('vote')) return 'game';
  if (kinds.has('parts') && (slide.blocks.find((b) => b.kind === 'parts') as { quiz?: boolean }).quiz) return 'game';
  if (kinds.has('bignumber')) return 'spotlight';
  const core = slide.blocks.filter((b) => !(ENRICHMENT_KINDS as readonly string[]).includes(b.kind));
  if (core.every((b) => b.kind === 'timer') && (index === 0 || !core.length)) return 'stage';
  if (core.length === 1 && core[0]!.kind === 'reveal') return 'spotlight';
  return 'split';
}

/** The kinds of rich content Leo adds to slides. */
export const ENRICHMENT_KINDS = [
  'fact',
  'analogy',
  'example',
  'myth',
  'terms',
  'steps',
  'mystery',
  'truefalse',
  'bignumber',
] as const;

export const presentationDeckSchema = z
  .object({
    template: z.enum(presentationTemplateIds),
    slides: z.array(slideSchema).min(2).max(6),
  })
  .strict();
export type PresentationDeck = z.infer<typeof presentationDeckSchema>;

/** Immutable deck edits shared by the authoring UI and slide persistence checks. */
export function appendPresentationSlide(deck: PresentationDeck, slide: Slide): PresentationDeck {
  return deck.slides.length >= 6 ? deck : presentationDeckSchema.parse({ ...deck, slides: [...deck.slides, slide] });
}

export function duplicatePresentationSlide(deck: PresentationDeck, index: number): PresentationDeck {
  if (deck.slides.length >= 6 || !deck.slides[index]) return deck;
  const slides = [...deck.slides];
  slides.splice(index + 1, 0, { ...slides[index]!, blocks: [...slides[index]!.blocks] });
  return presentationDeckSchema.parse({ ...deck, slides });
}

export function movePresentationSlide(deck: PresentationDeck, index: number, delta: -1 | 1): PresentationDeck {
  const target = index + delta;
  if (index < 0 || target < 0 || target >= deck.slides.length) return deck;
  const slides = [...deck.slides];
  [slides[index], slides[target]] = [slides[target]!, slides[index]!];
  return presentationDeckSchema.parse({ ...deck, slides });
}

export function removePresentationSlide(deck: PresentationDeck, index: number): PresentationDeck {
  if (deck.slides.length <= 2 || index < 0 || index >= deck.slides.length) return deck;
  return presentationDeckSchema.parse({ ...deck, slides: deck.slides.filter((_, i) => i !== index) });
}

/** Which template suits a section, from its classroom role and the lesson's subject words. */
export function chooseTemplate(
  role: 'hook' | 'explore' | 'flipped' | 'check' | undefined,
  topic: string,
  _hasQuestion = false,
): PresentationTemplateId | null {
  const t = topic.toLowerCase();
  if (role === 'flipped') return 'teach-back';
  if (role === 'check' || !role) return null;
  if (role === 'hook') return 'freeform';
  if (/\b(area|volume|formula|angle|triangle|circle|fraction|equation|theorem|pattern|symmetry|geometry|algebra|perimeter)(?:s|es)?\b/.test(t))
    return 'find-the-rule';
  if (/\b(history|ancient|empire|civili[sz]ation|harappa\w*|indus|mughal|fort|temple|pillar|coin|archaeolog\w*|dynasty|king)(?:s|es)?\b/.test(t))
    return 'read-the-evidence';
  if (/\b(atom|molecul\w*|particle|ion|bond|orbital|crystal|state of matter|solid|liquid|gas|dissolv\w*|reaction|element)(?:s|es)?\b/.test(t))
    return 'zoom-in';
  if (/\b(dam|pollution|deforestation|climate|energy|debate|should|rights|government|election|migration|resource)(?:s|es)?\b/.test(t))
    return 'take-a-side';
  if (/\b(plant and animal|compare|versus|vs\.?|difference|artery|vein|monocot|dicot)(?:s|es)?\b/.test(t))
    return 'side-by-side';
  if (/\b(gear|lever|pulley|circuit|force|motion|magnet|light|lens|sound|pressure|machine|engine|electric\w*)(?:s|es)?\b/.test(t))
    return 'predict-first';
  return 'freeform';
}

export type DeckSource = {
  title: string;
  /** The section's slide text or reading text. */
  body: string;
  /** The model's labelled parts, in order. */
  parts: string[];
  /** A multiple-choice question about the topic, when the lesson has one. */
  question?: { question: string; choices: string[]; answer: number; explanation: string };
  /** The teach-back task and what a good explanation includes. */
  teachBack?: { task: string; guidance: string };
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
/** The body's first few points, without bullet marks. */
function points(body: string, n = 4) {
  return body
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter((l) => l.length > 2)
    .slice(1, n + 1)
    .map((l) => clip(l, 200));
}
const firstLine = (body: string, fallback: string) =>
  clip(body.split(/\n+/).map((l) => l.replace(/^\s*[-•*]\s*/, '').trim()).find(Boolean) ?? fallback, 400);

/**
 * A complete deck for a section from its own content. Wording is plain and general; the lesson
 * writer replaces it with topic-specific wording when the AI is available.
 */
export function scaffoldDeck(template: PresentationTemplateId, src: DeckSource): PresentationDeck {
  const t = presentationTemplate(template);
  const name = clip(src.title, 120);
  const parts = src.parts.slice(0, 6);
  const partVote = parts.length >= 2 ? parts : ['Strongly agree', 'Not sure', 'Disagree'];
  const q = src.question && src.question.choices.length >= 2 ? src.question : undefined;
  const qVote = q
    ? { options: q.choices.slice(0, 6).map((c) => clip(c, 80)), answer: q.answer < 6 ? q.answer : undefined }
    : { options: ['Yes', 'No', 'Not sure'], answer: undefined };
  const keyPoints = points(src.body);
  const explain = keyPoints.length
    ? ({ kind: 'list', items: keyPoints } as const)
    : ({ kind: 'reveal', label: 'Show the idea', answer: firstLine(src.body, name) } as const);
  const S = (step: string, question: string, rest: Partial<Slide> = {}): Slide => ({
    step,
    question: clip(question, 200),
    text: '',
    say: '',
    blocks: [],
    ...rest,
  });
  const [s1, s2, s3, s4] = t.steps as [string, string, string, string];
  let slides: Slide[];
  switch (template) {
    case 'freeform': {
      const lines = src.body.split(/\n+/).map(line => line.replace(/^\s*[-•*]\s*/, '').trim())
        .filter(line => line && line.toLowerCase() !== name.toLowerCase());
      slides = [S('Overview', name, { scene: 'stage', text: clip(lines.shift() ?? '', 400) })];
      if (parts.length >= 2) {
        slides.push(S('Two details', `Compare ${parts[0]} and ${parts[1]}.`, {
          scene: 'stage', text: 'Which difference could matter for how they work?',
          say: 'Invite a sketch or a spoken explanation. Ask which feature supports it.',
        }));
      }
      for (const line of lines.slice(0, 3)) {
        slides.push(S('Detail ' + slides.length, line.length > 200 ? name : line, {
          scene: 'split', text: line.length > 200 ? clip(line, 400) : '',
          say: 'Pause for a student question before adding more detail.',
        }));
      }
      const endings = [
        'What evidence would change your explanation?',
        'Sketch a change and predict its effect.',
        'Which question would you investigate next, and how?',
        'Give a different explanation that fits the same evidence.',
      ];
      const index = Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % endings.length;
      slides.push(S('Your idea', endings[index]!, { scene: 'stage', say: 'Accept a drawing, a written response or a partner discussion.' }));
      break;
    }
    case 'predict-first':
      slides = [
        S(s1, q ? q.question : `What do you think will happen with ${name}?`, {
          say: 'Count hands for each choice. Do not hint. Every student must pick one.',
          blocks: [{ kind: 'vote', id: 'guess', options: qVote.options }],
        }),
        S(s2, 'Find someone who disagrees. Change their mind.', {
          say: 'Pair students who disagree. After the timer, count hands again.',
          blocks: [{ kind: 'timer', seconds: 120 }, { kind: 'vote', id: 'guess', options: qVote.options }],
        }),
        S(s3, 'Watch the model. Were you right?', {
          say: 'Pause before you show it. Ask everyone to point to their answer first.',
          blocks: [
            { kind: 'vote', id: 'guess', options: qVote.options, ...(qVote.answer !== undefined ? { answer: qVote.answer } : {}) },
            ...(q ? [{ kind: 'reveal' as const, label: 'Show why', answer: clip(q.explanation, 600) }] : []),
          ],
        }),
        S(s4, `What is the rule behind ${name}?`, {
          say: 'Let the class say the rule first, then show it.',
          blocks: [explain],
        }),
      ];
      break;
    case 'side-by-side':
      slides = [
        S(s1, `Look at ${name}. What is the same, and what is different?`, {
          say: 'Let students argue before you name anything.',
          blocks: [{ kind: 'timer', seconds: 45 }],
        }),
        S(s2, 'Pick a part. Where does it belong?', {
          say: 'Pick a part and wait for hands before you show the answer.',
          blocks: [{ kind: 'parts', prompt: 'Both, or only one?' }],
        }),
        S(s3, 'Why are they different?', {
          say: 'Give pairs one minute, then take two answers.',
          blocks: [{ kind: 'timer', seconds: 60 }, { kind: 'board', left: 'The same', right: 'Different' }],
        }),
        S(s4, q ? q.question : 'Which one is it?', {
          say: 'Take a vote, then ask what evidence they used.',
          blocks: [
            { kind: 'vote', id: 'decide', options: qVote.options, ...(qVote.answer !== undefined ? { answer: qVote.answer } : {}) },
            ...(q ? [{ kind: 'reveal' as const, label: 'Show the answer', answer: clip(q.explanation, 600) }] : []),
          ],
        }),
      ];
      break;
    case 'take-a-side':
      slides = [
        S(s1, `Is ${name} worth it?`, {
          text: 'First vote. Go with your gut.',
          say: 'Count the first vote and leave it. You will compare it at the end.',
          blocks: [{ kind: 'vote', id: 'first', options: ['For', 'Against'] }],
        }),
        S(s2, 'Pick your strongest point.', {
          say: 'Split the room. Each side picks its strongest point and one student speaks for it.',
          blocks: [{ kind: 'board', left: 'For', right: 'Against' }, { kind: 'timer', seconds: 180 }],
        }),
        S(s3, 'Where has this really happened?', {
          text: firstLine(src.body, name),
          say: 'Ask who gained, who lost, and who should decide.',
          blocks: [explain],
        }),
        S(s4, `Is ${name} worth it?`, {
          say: 'Ask someone who changed sides to explain what moved them.',
          blocks: [{ kind: 'vote', id: 'second', options: ['For', 'Against'], compareWith: 'first' }],
        }),
      ];
      break;
    case 'teach-back':
      slides = [
        S(s1, 'Learn your part. You teach it next.', {
          text: src.teachBack ? clip(src.teachBack.task, 400) : '',
          say: 'Give each group one part. They use the textbook page and the model.',
          blocks: [
            parts.length
              ? { kind: 'list', items: parts.map((p, i) => `Group ${i + 1}: ${p}`) }
              : { kind: 'list', items: ['Group 1', 'Group 2', 'Group 3'] },
            { kind: 'timer', seconds: 180 },
          ],
        }),
        S(s2, 'Teach us your part.', {
          say: 'Hand over the pointer. The group turns the model itself.',
          blocks: [
            { kind: 'list', items: ['What is it?', 'What does it do?', 'What happens if it stops working?'] },
            { kind: 'timer', seconds: 60 },
          ],
        }),
        S(s3, 'Ask the group something they did not explain.', {
          text: 'What would happen if…   How do we know…   Why not…',
          say: 'The teaching group must answer. If they cannot, any student may help.',
          blocks: src.teachBack ? [{ kind: 'reveal', label: 'What a good answer covers', answer: clip(src.teachBack.guidance, 600) }] : [],
        }),
        S(s4, q ? q.question : `How well can you explain ${name} now?`, {
          say: 'Let them argue first, then show the answer.',
          blocks: [
            { kind: 'vote', id: 'check', options: qVote.options, ...(qVote.answer !== undefined ? { answer: qVote.answer } : {}) },
            ...(q ? [{ kind: 'reveal' as const, label: 'Show the answer', answer: clip(q.explanation, 600) }] : []),
          ],
        }),
      ];
      break;
    case 'find-the-rule':
      slides = [
        S(s1, q ? q.question : `Estimate first: what do you expect for ${name}?`, {
          say: 'Make clear what stays the same. Then count hands.',
          blocks: [{ kind: 'vote', id: 'estimate', options: qVote.options }],
        }),
        S(s2, 'Measure it on the model. Do you want to change your guess?', {
          say: 'Do one step at a time and stop. Ask who wants to change their estimate.',
          blocks: [{ kind: 'timer', seconds: 90 }],
        }),
        S(s3, 'Say the rule in your own words.', {
          say: 'Ask a student to say the rule aloud before you show it.',
          blocks: [{ kind: 'reveal', label: 'Show the rule', answer: firstLine(src.body, name) }],
        }),
        S(s4, 'Use the rule on a new example.', {
          say: 'Let groups name what they must measure first. Then work it together.',
          blocks: q ? [{ kind: 'reveal', label: 'Show the working', answer: clip(q.explanation, 600) }] : [explain],
        }),
      ];
      break;
    case 'zoom-in':
      slides = [
        S(s1, `What do you see? Why does it happen?`, {
          say: 'Collect reasons without judging them. Ask “compared with what?”',
          blocks: [{ kind: 'timer', seconds: 60 }],
        }),
        S(s2, 'Zoom in. What changed, and what stayed the same?', {
          say: 'Turn the model slowly and name each part as you reach it.',
          blocks: parts.length ? [{ kind: 'parts', prompt: '' }] : [explain],
        }),
        S(s3, `“${clip(name, 60)} happens because…”`, {
          text: 'Finish the sentence with your partner.',
          say: 'Ask pairs to finish the sentence in words, then compare with the answer.',
          blocks: [{ kind: 'timer', seconds: 60 }, { kind: 'reveal', label: 'Show one answer', answer: firstLine(src.body, name) }],
        }),
        S(s4, 'What if it were different? What would happen next?', {
          say: 'Follow each idea one step further: “and then what would happen?”',
          blocks: [{ kind: 'board', left: 'First…', right: 'And then…' }],
        }),
      ];
      break;
    case 'read-the-evidence':
      slides = [
        S(s1, `Look at ${name}. Say only what you can see.`, {
          text: 'No guesses yet.',
          say: 'Accept only what they can see. Ask “what do you see that says so?”',
          blocks: [{ kind: 'timer', seconds: 60 }],
        }),
        S(s2, 'Look at each clue.', {
          say: 'Send one student to the board for each clue. Ask what the clue tells us.',
          blocks: parts.length ? [{ kind: 'parts', prompt: 'What does this clue tell us?' }] : [explain],
        }),
        S(s3, q ? q.question : 'What was it for?', {
          text: 'Name the clue that supports you.',
          say: 'Ask for the clue behind each vote.',
          blocks: [{ kind: 'vote', id: 'claim', options: qVote.options }, { kind: 'timer', seconds: 120 }],
        }),
        S(s4, 'What can we still not know?', {
          say: 'End on what is unknown, and how we might find out.',
          blocks: [{ kind: 'board', left: 'We know', right: 'We still wonder' }],
        }),
      ];
      break;
    default:
      slides = [
        S(s1, `Look closely at ${name}.`, {
          text: 'Look for 30 seconds. No talking yet.',
          say: 'Start the timer and say nothing. Turn the model slowly.',
          blocks: [{ kind: 'timer', seconds: 30 }],
        }),
        S(s2, 'What do you notice? What do you wonder?', {
          say: 'Write two or three answers in the students’ own words. Do not correct anything yet.',
          blocks: [{ kind: 'board', left: 'We notice', right: 'We wonder' }],
        }),
        S(s3, name, {
          text: firstLine(src.body, ''),
          say: 'Show one part at a time. Ask the question before you move on.',
          blocks: parts.length ? [{ kind: 'parts', prompt: '' }] : [explain],
        }),
        S(s4, parts.length >= 2 ? 'Which part matters most, and why?' : 'What is the most important idea here?', {
          text: 'Tell your neighbour your reason, then raise your hand.',
          say: 'There is no single right answer. Ask one student from each choice to defend it.',
          blocks: [{ kind: 'vote', id: 'decide', options: partVote }, { kind: 'timer', seconds: 120 }],
        }),
      ];
  }
  return presentationDeckSchema.parse({ template, slides });
}

export type EnrichmentBlock = Extract<SlideBlock, { kind: (typeof ENRICHMENT_KINDS)[number] }>;

/**
 * Adds rich content to a deck: `extras[i]` goes on slide i, at most two cards per slide and never
 * past the slide's block limit. Invalid cards are dropped, so a weak answer never breaks the deck.
 */
export function enrichDeck(deck: PresentationDeck, extras: readonly (readonly unknown[] | undefined)[]): PresentationDeck {
  const slides = deck.slides.map((slide, i) => {
    const kept: SlideBlock[] = [];
    for (const raw of extras[i] ?? []) {
      const b = slideBlockSchema.safeParse(raw);
      if (!b.success || !(ENRICHMENT_KINDS as readonly string[]).includes(b.data.kind)) continue;
      if (kept.some((k) => k.kind === b.data.kind)) continue;
      kept.push(b.data);
      if (kept.length === 2) break;
    }
    const room = Math.max(0, 6 - slide.blocks.length);
    return { ...slide, blocks: [...slide.blocks, ...kept.slice(0, room)] };
  });
  const checked = presentationDeckSchema.safeParse({ ...deck, slides });
  return checked.success ? checked.data : deck;
}
