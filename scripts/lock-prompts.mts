/** Records the text behind each AI prompt version (`npm run prompts:lock`), so a changed text needs a new version. */
import { readFileSync, writeFileSync } from 'node:fs';
import { AI_PROMPTS } from '../packages/db/src/ai-prompts';
import { promptHash } from '../packages/db/src/ai-prompt-store';

const file = new URL('../packages/db/src/ai-prompts.lock.json', import.meta.url);
const lock = (() => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
})();
for (const p of AI_PROMPTS) {
  const id = `${p.key}@${p.version}`;
  const hash = promptHash(p.text);
  if (lock[id] && lock[id] !== hash) {
    console.error(`${id}: the text changed. Give it a new version in packages/db/src/ai-prompts.ts first.`);
    process.exitCode = 1;
  } else lock[id] = hash;
}
writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(lock).sort()), null, 2)}\n`);
