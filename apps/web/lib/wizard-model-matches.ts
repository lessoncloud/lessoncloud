import type { WizardModel } from '@lessoncloud/types';

const weak = new Set(
  'a an the of and in for human body model models 3d system systems structure structures diagram anatomy parts'.split(
    ' ',
  ),
);
const tokens = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const sameWord = (a: string, b: string) => a === b || a + 's' === b || b + 's' === a;
const astronomical = /\b(?:solar system|planetary system|orrery)\b/;
const numberSuffix = /\s+(?:v(?:ersion)?\s*)?\d+$/;

function relevance(words: string[], title: string) {
  const parts = tokens(title);
  const matches = (word: string) => parts.some((p) => sameWord(word, p));
  const topic = words.join(' ');
  const name = parts.join(' ');
  // Keep solar energy equipment and anatomy out of a planetary lesson.
  if (astronomical.test(topic)) {
    if (astronomical.test(name)) return 10;
    if (/\b(?:planets|planetary orbits|sun and planets)\b/.test(name)) return 5;
    return 0;
  }
  const specific = words.filter((w) => !weak.has(w) && !/^\d+$/.test(w));
  if (!specific.length) return 0;
  const hits = specific.filter(matches).length;
  // A shared qualifier alone (e.g. "electric" in "electric motor") isn't a match.
  if (hits < Math.ceil((specific.length * 2) / 3)) return 0;
  if (words.includes('system') && !matches('system') && specific.length === 1) return 0;
  return hits * 2 + Number(name.includes(topic));
}

export function rankWizardModels(
  models: WizardModel[],
  search: string,
  suggest: boolean,
): WizardModel[] {
  const terms = [...new Set(tokens(search))];
  const words = !suggest && terms.length > 1 ? terms.filter((w) => w !== 'human') : terms;
  const ranked = models
    .map((model) => ({
      model,
      score: suggest
        ? relevance(words, model.title)
        : words.filter((w) => model.title.toLowerCase().includes(w)).length,
    }))
    .filter(({ score }) => score > 0 || (!suggest && !words.length))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.model.hotspots - a.model.hotspots ||
        a.model.title.length - b.model.title.length,
    );
  const seen = new Set<string>();
  return ranked.map(({ model }) => {
    const key = tokens(model.title).join(' ').replace(numberSuffix, '');
    const suggested = suggest && seen.size < 2 && !seen.has(key);
    if (suggested) seen.add(key);
    return { ...model, suggested };
  });
}
