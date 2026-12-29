import assert from 'node:assert/strict';
import test from 'node:test';
import { LESSON_CATEGORIES, classifyTopic, classificationSchema, bloomLevels, inferBloom, sectionBloom } from './lesson-design';
import { guidedSlides, slideLabel, teachingLayouts, teachingSlide, type TeachingLayout } from './slide-layouts';
import { lessonGoalSchema, fallbackOutline, confirmedOutlineSchema } from './lesson-wizard';
import { lessonPlanSchema, lessonPlanRequestSchema } from './lesson-plan';
import { lessonTemplate } from './lesson-template';
import {
  chooseTemplate, enrichDeck, presentationDeckSchema, presentationTemplateIds, scaffoldDeck, slideSchema,
} from './presentation-templates';

const classification = { categoryId: 'medical', subcategoryId: 'cardiology' };
const goal = {
  topic: 'Heart valves', subject: 'Biology', classification,
  objectives: ['Identify the valves', 'Design a model of a valve'],
  bloomLevels: ['Remember', 'Create'] as ['Remember', 'Create'], templateId: 'look-closely' as const,
};

test('3DPlayground identifiers stay paired and filterable', () => {
  assert.equal(LESSON_CATEGORIES.length, 24);
  const pairs = LESSON_CATEGORIES.flatMap(c => c.subcategories.map(s =>
    classificationSchema.parse({categoryId: c.id, subcategoryId: s.id})));
  assert.equal(new Set(pairs.map(p => JSON.stringify(p))).size, 216);
  assert.deepEqual(classifyTopic('Human heart valves'), classification);
  assert.throws(() => classificationSchema.parse({...classification, categoryId: 'history'}));
  assert.equal(classifyTopic('An unfamiliar lesson'), undefined);
});

test('goals and lesson snapshots retain teacher choices, and legacy goals load', () => {
  assert.deepEqual(lessonGoalSchema.parse(goal), goal);
  assert.throws(() => lessonGoalSchema.parse({...goal, bloomLevels: ['Create']}));
  assert.deepEqual(lessonGoalSchema.parse({objective: 'Name the parts', subject:'Biology'}).objectives, ['Name the parts']);
  const plan = lessonTemplate(lessonPlanRequestSchema.parse({topic:'Heart valves', audience:'Class 7', durationMinutes:30}));
  const restored = lessonPlanSchema.parse(JSON.parse(JSON.stringify({...plan, ...goal})));
  assert.deepEqual(restored.classification, classification);
  assert.deepEqual(restored.bloomLevels, goal.bloomLevels);
  assert.equal(restored.templateId, 'look-closely');
});

test('each Bloom level has an observable task and the check targets the highest selected outcome', () => {
  assert.deepEqual(['Recall','Explain','Calculate','Compare','Justify','Design'].map(inferBloom), bloomLevels);
  assert.equal(sectionBloom('check', ['Evaluate','Remember'], 0), 'Evaluate');
});

test('all layouts and nine templates round trip with and without model labels', () => {
  for (const parts of [[], ['Leaf','Stem']]) {
    for (const id of Object.keys(teachingLayouts) as TeachingLayout[]) {
      const slide = teachingSlide(id, 'Plant growth', 'First sentence. Another sentence.', parts);
      assert.deepEqual(slideSchema.parse(JSON.parse(JSON.stringify(slide))), slide);
    }
    for (const template of presentationTemplateIds) {
      const deck = scaffoldDeck(template, {title:'Plant growth', body:'a'.repeat(1200), parts});
      assert.deepEqual(presentationDeckSchema.parse(JSON.parse(JSON.stringify(deck))), deck);
      for (const slide of deck.slides) {
        assert.ok(slide.text.length <= 150);
        if (!parts.length) assert.ok(!slide.blocks.some(b => b.kind === 'parts'));
      }
    }
  }
});

test('all guided stages survive confirmation with the selected learning design', () => {
  for (const kind of ['mystery', 'claim', 'story', 'visual'] as const) {
    const input = {prompt:'Human heart', audience:'Class 7', goal, minutes:30,
      models:[{reference:'sketchfab:'+'a'.repeat(32),title:'Heart'}],
      format:'presentation' as const, language:'en' as const,
      flow:{kind, subject:goal.subject, objective:goal.objectives[0]!, band:'6–8' as const}};
    const outline = confirmedOutlineSchema.parse({...fallbackOutline(input), goal, models:input.models,
      format:input.format, language:input.language});
    outline.sections.forEach((section, index) => {
      assert.deepEqual(section.teachingStage, {kind, index});
      const slides = guidedSlides(section.teachingStage!, {title:section.title, body:section.summary, parts:[]}, section.summary);
      assert.equal(slides.length, 2);
    });
  }
});

test('purpose overrides subject and prediction checks keep the key and hide enrichment', () => {
  assert.equal(chooseTemplate('explore','History',false,'Compare two sources'), 'side-by-side');
  const deck = scaffoldDeck('predict-first',{title:'Gear train',body:'Study the gears.',parts:[],
    question:{question:'Which way?',choices:['Left','Right'],answer:1,explanation:'Adjacent gears turn in opposite directions.'}});
  const enriched = enrichDeck(deck, [[{kind:'fact', text:'Right'}]]);
  assert.deepEqual(enriched.slides[0], deck.slides[0]);
  const votes = deck.slides.flatMap(s => s.blocks.filter(b => b.kind === 'vote'));
  assert.equal(votes[0]?.answer,undefined);
  assert.equal(votes[1]?.answer,1);
});

test('slides never show planning words to the class', () => {
  for (const id of Object.keys(teachingLayouts) as TeachingLayout[]) {
    const { step } = teachingSlide(id, 'Plant growth', 'A fact.', []);
    assert.notEqual(step, teachingLayouts[id]);
    assert.equal(slideLabel(step), step);
  }
  assert.equal(slideLabel('Hero visual'), 'First look');
  assert.equal(slideLabel('Your reasoning'), 'Explain it yourself');
  assert.equal(slideLabel('Detail 2'), 'Look closer');
  assert.equal(slideLabel('Counting Planets'), 'Counting Planets');
});
