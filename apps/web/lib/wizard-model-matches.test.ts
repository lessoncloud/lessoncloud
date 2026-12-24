import assert from 'node:assert/strict';
import test from 'node:test';
import { rankWizardModels } from './wizard-model-matches';
const catalog = [
  'Digestive system',
  'Digestive System 2',
  'Nervous System',
  'Solar panel',
  'Solar System',
  'Solar System 2',
  'Orrery',
  'Human Heart',
  'Electric guitar',
].map((title, i) => ({
  title,
  reference: String(i),
  hotspots: 100 - i,
  source: 'library' as const,
}));
test('solar system never selects anatomy or solar equipment, even with more hotspots', () => {
  const results = rankWizardModels(catalog, 'solar system', true);
  assert.deepEqual(
    results.filter((m) => m.suggested).map((m) => m.title),
    ['Solar System', 'Orrery'],
  );
  assert.deepEqual(rankWizardModels(catalog.slice(0, 4), 'the solar system', true), []);
});
test('shared generic words and partial phrases are insufficient', () => {
  for (const term of ['system', 'human body', 'electric motor', 'respiratory system', ''])
    assert.deepEqual(rankWizardModels(catalog, term, true), []);
});
test('two numbered variants do not consume two teaching sections', () => {
  const results = rankWizardModels(catalog, 'human digestive system', true);
  assert.equal(results.length, 2);
  assert.equal(results.filter((m) => m.suggested).length, 1);
  assert.equal(rankWizardModels(catalog, 'human heart', true)[0]?.title, 'Human Heart');
});
test('manual browsing retains the full catalog and partial search without auto picks', () => {
  assert.equal(rankWizardModels(catalog, '', false).length, catalog.length);
  const results = rankWizardModels(catalog, 'diges', false);
  assert.equal(results.length, 2);
  assert.ok(results.every((m) => !m.suggested));
});
