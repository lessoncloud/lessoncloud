import { sceneFor, slideSchema, type Slide, type SlideBlock } from './presentation-templates';

/** Recipes use the existing portable slide blocks. Authors can edit them after insertion. */
export const teachingLayouts = {
  hero: 'Hero visual',
  annotated: 'Annotated visual',
  diagram: 'Progressive diagram',
  split: 'Split explanation',
  compare: 'Comparison',
  cause: 'Cause and effect',
  process: 'Process',
  worked: 'Worked example',
  misconception: 'Misconception',
  evidence: 'Evidence',
  retrieval: 'Retrieval',
  transfer: 'Transfer',
  summary: 'Summary',
} as const;
export type TeachingLayout = keyof typeof teachingLayouts;

/** What the class reads above a slide, at most 24 characters. `teachingLayouts` names the design for the teacher. */
const learnerLabels: Record<TeachingLayout, string> = {
  hero: 'First look',
  annotated: 'Look closer',
  diagram: 'How it fits together',
  split: 'The key idea',
  compare: 'Spot the difference',
  cause: 'What causes what',
  process: 'Step by step',
  worked: 'Work it through',
  misconception: 'Common mix-up',
  evidence: 'What the evidence says',
  retrieval: 'What do you remember?',
  transfer: 'Try a new case',
  summary: 'Putting it together',
};

/** Planning words saved on slides, and what the class sees instead. */
const PLANNING_LABELS = new Map<string, string>([
  ...(['hero', 'annotated', 'diagram', 'split', 'worked', 'misconception', 'retrieval', 'transfer'] as const)
    .map((id) => [teachingLayouts[id].toLowerCase(), learnerLabels[id]] as const),
  ['your reasoning', 'Explain it yourself'],
  ['two details', 'Two things to notice'],
  ['detail', 'Look closer'],
  ['align', 'Line them up'],
  ['infer', 'What it tells us'],
  ['whole', 'The whole picture'],
  ['mechanism', 'How it works'],
  ['consequence', 'Why it matters'],
  ['prepare', 'Get ready to teach'],
  ['reconstruct', 'Rebuild it'],
  ['justify', 'Give your reasons'],
  ['limits', "What we can't tell"],
]);

/**
 * The label to show for a slide. Lessons made before 2026-12-29, and the template decks, store
 * planning words such as "Hero visual"; anything else is shown as written.
 */
export function slideLabel(step: string): string {
  const key = step.trim().toLowerCase();
  return PLANNING_LABELS.get(key) ?? (/^detail \d+$/.test(key) ? 'Look closer' : step);
}

export function teachingSlide(layout: TeachingLayout, title: string, body: string, labels: string[]): Slide {
  const subject = title.trim().slice(0, 85) || 'the topic';
  const facts = body.split(/\n+|(?<=[.!?])\s+/).map(s => s.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean).slice(0, 4);
  const detail = facts[0]?.slice(0, 300) || subject;
  const reveal = (label: string): SlideBlock => ({ kind: 'reveal', label, answer: detail });
  const board = (left: string, right: string): SlideBlock => ({ kind: 'board', left, right });
  const make = (question: string, say: string, scene: Slide['scene'], blocks: SlideBlock[] = [], text = '') =>
    slideSchema.parse({ step: learnerLabels[layout], question, say, scene, blocks, text });
  switch (layout) {
    case 'hero':
      return make(subject, 'Pause for silent observation. Ask for one detail that raises a question.', 'stage', [], 'What catches your attention?');
    case 'annotated':
      return make('Which detail helps explain ' + subject + '?', 'Name one feature, then ask what it does.', 'split',
        labels.length ? [{ kind: 'parts', prompt: 'What does this part do?' }] : [reveal('Show one clue')]);
    case 'diagram':
      return make('How do the parts fit together?', 'Sketch each connection before revealing the next part.', 'split',
        [{ kind: 'list', items: labels.length ? labels.slice(0, 5).map(x => x.slice(0, 100)) : ['Draw the whole', 'Mark one part', 'Connect it to the next part'] }], subject);
    case 'split':
      return make(subject, detail, 'split', [], detail.length <= 130 ? detail : 'Which detail explains the relationship?');
    case 'compare':
      return make('What distinguishes the two cases?', 'Use the same feature to compare both cases.', 'split',
        [board(labels[0]?.slice(0, 40) || 'First case', labels[1]?.slice(0, 40) || 'Second case')], subject);
    case 'cause':
      return make('What happens if one condition changes?', 'Ask for the mechanism between the change and the result.', 'split',
        [board('What changes', 'Predicted effect')], subject);
    case 'process':
      return make('How does the process unfold?', 'Ask for the next step before revealing it.', 'split',
        [{ kind: 'steps', items: ['Identify the starting state', 'Trace the change', 'Describe the result'] }], subject);
    case 'worked':
      return make('How would you solve this example?', 'Demonstrate the method, then change one input for a second attempt.', 'spotlight',
        [{ kind: 'steps', items: ['List the known quantities', 'Choose a rule and substitute', 'Check the result and its units'] }], subject);
    case 'misconception':
      return make('What might someone misunderstand about ' + subject + '?', 'Collect an initial explanation. Test it against the evidence.', 'spotlight', [reveal('Check the explanation')]);
    case 'evidence':
      return make('Which claim does the evidence support?', 'Separate what students observe from what they infer.', 'split',
        [board('Observation', 'Inference')], subject);
    case 'retrieval':
      return make('What can you recall about ' + subject + '?', 'Allow quiet writing before anyone shares.', 'spotlight', [reveal('Check your recall')]);
    case 'transfer':
      return make('Where else could this idea apply?', 'Ask each learner to justify a prediction in an unfamiliar case.', 'spotlight', [], 'Choose a new example of ' + subject + ' and explain your prediction.');
    case 'summary':
      return make(subject, 'Ask students to connect the ideas in a single sentence.', 'spotlight',
        [{ kind: 'list', items: (facts.length ? facts : [subject]).map(s => s.slice(0, 150)) }]);
  }
}

/** Two short beats per guided section, with the last stage reserved for independent practice. */
const stageLayouts = {
  mystery: ['hero', 'cause', 'evidence', 'split', 'retrieval', 'misconception', 'transfer'],
  story: ['hero', 'split', 'evidence', 'compare', 'cause', 'transfer', 'summary'],
  visual: ['hero', 'annotated', 'process', 'diagram', 'cause', 'transfer', 'retrieval'],
  claim: ['hero', 'evidence', 'annotated', 'compare', 'evidence', 'summary', 'transfer'],
} as const;

export function guidedSlides(
  stage: { kind: keyof typeof stageLayouts; index: number },
  source: { title: string; body: string; parts: string[] },
  plan: string,
): Slide[] {
  const layout = stageLayouts[stage.kind][stage.index] ?? 'split';
  const first = teachingSlide(layout, source.title, source.body, source.parts);
  const opening = stage.index === 0;
  const prediction = stage.kind === 'mystery' && stage.index === 1;
  if (opening || prediction) {
    first.question = source.title;
    // Without Leo's wording, the opening shows the section's fact rather than a bare prompt.
    first.text = (opening && factFromNote(plan)) ||
      (opening ? 'What question does this raise?' : 'Record a prediction before seeing the clues.');
  }
  first.say = plan.slice(0, 400);
  const response = stage.index === 6 ? 'Explain your reasoning independently.'
    : prediction ? 'What observation would change your prediction?'
    : opening ? 'What would you need to find out first?'
    : layout === 'compare' ? 'Which difference matters most, and why?'
    : layout === 'cause' ? 'How does the first change lead to the next?'
    : layout === 'evidence' ? 'What other conclusion fits these clues?'
    : layout === 'retrieval' ? 'Compare your reconstruction with a partner.'
    : layout === 'transfer' ? 'What stayed the same in the new case?'
    : 'Explain one connection in your own words.';
  const label = stage.index === 6 ? 'On your own'
    : prediction ? 'Test your prediction'
    : opening ? 'What to find out'
    : layout === 'compare' ? 'What matters most'
    : layout === 'cause' ? 'Connect the steps'
    : layout === 'evidence' ? 'Another explanation?'
    : layout === 'retrieval' ? 'Compare with a partner'
    : layout === 'transfer' ? 'What stayed the same'
    : 'Explain it yourself';
  return [first, slideSchema.parse({
    step: label, question: response, scene: 'spotlight',
    say: 'Accept a sketch or a spoken explanation. Ask what supports it before giving feedback.',
  })];
}

/** Leading teacher instructions that introduce a fact: "State that ice floats." → "Ice floats." */
const FACT_LEAD = /^(?:state|explain|tell (?:the )?(?:class|students)|show|point out|note|share|remind (?:the )?(?:class|students)|mention|emphasi[sz]e|clarify) that\s+/i;
/** Teacher notes that are only instructions, with no fact to put on screen. */
const INSTRUCTION = /^(?:ask|invite|pause|point|give|let|listen|request|wait|have|pick|name|sketch|accept|draw|call|take|use|start|begin|move|prompt|encourage|circulate|model|demonstrate|repeat|check|collect|display|read|say|write)\b/i;

/**
 * The fact in a teacher's note, phrased for the screen, or '' when the note only gives
 * instructions. Used when Leo's slide wording is missing, so the screen still teaches something.
 */
export function factFromNote(note: string, maxWords = 25) {
  const sentence = note.trim().split(/(?<=[.!?])\s+/)[0]?.trim() ?? '';
  if (!sentence) return '';
  const stripped = sentence.replace(FACT_LEAD, '');
  if (stripped === sentence && INSTRUCTION.test(sentence)) return '';
  const words = stripped.split(/\s+/);
  const text = words.length > maxWords ? words.slice(0, maxWords).join(' ').replace(/[,;:]$/, '') + '…' : stripped;
  return (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 400);
}

/** Generic prompts from the slide skeletons, which say nothing about the topic on their own. */
const GENERIC_TEXT = new Set([
  'what question does this raise?', 'what catches your attention?', 'watch the slide', '',
]);

/**
 * Fills slides that would show only a generic prompt with the fact from their teacher note.
 * For decks Leo didn't reword.
 */
export function withNoteFacts(slides: Slide[]): Slide[] {
  return slides.map((slide) => {
    if (!GENERIC_TEXT.has(slide.text.trim().toLowerCase())) return slide;
    const fact = factFromNote(slide.say);
    return fact ? { ...slide, text: fact } : slide;
  });
}

/** A flat picture can't be turned from behind a caption, so its slides put the words beside it. */
export function besidePicture(slides: Slide[]): Slide[] {
  return slides.map((slide, i) => (sceneFor(slide, i) === 'stage' ? { ...slide, scene: 'split' } : slide));
}

/** A picture added later must be seen on at least one slide, also in a deck made without a visual. */
export function showPicture(slides: Slide[]): Slide[] {
  const beside = besidePicture(slides);
  return beside.some((slide, i) => sceneFor(slide, i) === 'split')
    ? beside
    : beside.map((slide, i) => (i === 0 ? { ...slide, scene: 'split' } : slide));
}

/** A section without a model or picture: its slides use the text layout instead of an empty stage. */
export function withoutVisualStage(slides: Slide[]): Slide[] {
  return slides.map((slide) => (slide.scene === 'stage' ? { ...slide, scene: 'spotlight' } : slide));
}
