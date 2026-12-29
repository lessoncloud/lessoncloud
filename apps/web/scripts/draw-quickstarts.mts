/**
 * One-off: draws the pictures for Home's Quickstarts (lib/quickstarts.ts) into public/quickstarts.
 * One at a time through the AI job queue, uncharged, so the AI worker on the PC must be running.
 *
 *   cd apps/web && npx tsx scripts/draw-quickstarts.mts --as <email> [--only slug,slug] [--redraw]
 *
 * `--as` is the account the queued jobs belong to. Safe to stop and run again: existing pictures are
 * kept unless --redraw is given.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadRootEnv } from '@lessoncloud/db/env';

loadRootEnv();
const { gatewayQuery } = await import('@lessoncloud/db/db-gateway');
const { aiConfig, runAiJob } = await import('../server/api/lib/ai');
const { STYLE } = await import('../server/api/lib/thumbnails');
const { QUICKSTART_TEMPLATES } = await import('../lib/quickstarts');
const sharp = (await import('sharp')).default;

/** What each picture shows. Only visible things: words about classes or lessons draw schoolchildren. */
const PICTURES: Record<string, string> = {
  'photosynthesis': 'A single large green leaf in close-up lit by warm sunbeams, with tiny water droplets on its surface and small glowing oxygen bubbles rising from it',
  'solar-system': 'The Sun and the planets of the solar system arranged along curved orbits, with ringed Saturn and banded Jupiter prominent, against deep blue space',
  'volcanoes': 'A cutaway volcano showing the magma chamber, the central vent and rock layers, with glowing lava flowing down one side and an ash cloud above',
  'water-cycle': 'A miniature landscape with the sea, mist rising, clouds, rain falling on snowy mountains and a river running back to the sea',
  'animal-cell': 'A rounded animal cell beside a boxy green plant cell, both cut open to show a nucleus, mitochondria and chloroplasts',
  'digestion': 'An anatomical model of the human digestive organs, stomach, liver and coiled intestines, standing on a plain stand',
  'simple-machines': 'A wooden lever on a pivot, a rope pulley lifting a crate and a wooden ramp with a barrel, neatly arranged on a table',
  'light-shadow': 'A bright beam of light bouncing off a flat mirror in a dim room beside a small object casting a crisp shadow',
  'earth-layers': 'Planet Earth with a wedge cut out to show the crust, orange mantle, glowing outer core and bright inner core',
  'food-web': 'A forest clearing with grass, a grasshopper, a frog, a snake and an eagle overhead',
  'acids-bases': 'Glass beakers of pink, purple, blue and green liquid beside a halved red cabbage and a lemon',
  'fractions': 'Three identical round wooden discs in a row seen from directly above: the first whole and blue, the second cut into two equal halves in green, the third cut into four equal quarters in orange',
  'indus-valley': 'An aerial view of an ancient brick city with a grid of streets, a large stepped bath and terracotta pots in the foreground',
  'circuit-sim': 'A battery, an open knife switch and a glowing light bulb joined by copper wires on a wooden board',
  'human-heart': 'A realistic anatomical human heart cut open to show its four chambers and valves, with red and blue vessels',
  'atoms-molecules': 'Ball-and-stick molecule models of water, methane and carbon dioxide in glossy coloured spheres',
  'newtons-laws': 'A steel Newton\'s cradle in mid swing beside a small toy cart on a track',
  'electromagnetism': 'A copper wire coil around an iron nail joined to a battery, with iron filings forming curved field patterns around it',
  'periodic-table': 'Rows of glossy spheres on a white surface that shrink steadily from left to right and grow from front to back',
  'dna-structure': 'A large glowing DNA double helix with coloured base pairs, seen from the side',
  'chemical-bonding': 'A cubic salt crystal lattice of green and purple spheres beside a small covalent molecule model',
  'lenses': 'Parallel light beams passing through a convex glass lens and meeting at a point, with a model of an eyeball cut open behind',
  'nervous-system': 'A single neuron with branching dendrites and a long axon wrapped in myelin, with a glowing pulse along it',
  'plate-tectonics': 'A block cutaway of the Earth\'s crust with one ocean plate sliding under a continent, forming mountains and a trench',
  'trigonometry': 'A tall lighthouse with a taut string from its top to the ground forming a right triangle, and a surveyor\'s instrument on a tripod',
  'conic-sections': 'A translucent glass cone sliced by coloured flat planes at different angles, showing a circle, an ellipse and a parabola',
  'french-revolution': 'A medieval stone fortress in Paris under a dramatic sky, with a tricolour flag and cannon in the foreground',
  'sorting': 'A row of coloured upright bars from short to tall, with two bars lifted and swapping places',
  'pendulum-sim': 'A brass pendulum bob swinging from a wooden stand, with faint motion trails showing its arc',
  'gear-trains': 'A train of meshed steel spur gears of different sizes on shafts, close-up, polished metal',
  'cardiac-cycle': 'A translucent human heart with its valves visible, one pair open and one pair closed, blood moving through the ventricles',
  'dna-replication': 'A DNA double helix being unzipped at a fork by a rounded enzyme, with two new strands forming',
  'protein-structure': 'A folded protein in ribbon style with coloured spiral helices and flat arrow sheets',
  'brachial-plexus': 'An anatomical model of the shoulder and upper arm bones with yellow branching nerves running from the neck to the arm',
  'nephron': 'A kidney cut in half beside an enlarged nephron with its looping tubule and red capillary tuft',
  'beam-bending': 'A steel I-beam resting on two supports, gently bowed under a heavy weight at its centre',
  'ic-engine': 'A cutaway of a single-cylinder petrol engine showing the piston, connecting rod, crankshaft and valves',
  'carnot-cycle': 'A transparent cylinder of gas with a movable piston placed between a glowing hot block and a frosty cold block',
  'op-amps': 'A small black integrated circuit chip on a breadboard with resistors, capacitors and coloured wires, close-up',
  'data-structures': 'A branching family-tree shape made of seven glossy spheres hanging in the air: one orange sphere at the top, two thin rods going down from it to two blue spheres, and two thin rods going down from each blue sphere to two green spheres. Wide gaps between neighbours, no rods between spheres of the same colour, seen straight from the front',
  'neural-networks': 'Several layers of glowing nodes joined by many thin luminous lines, seen at an angle on a dark blue background',
  'quantum-tunnelling': 'A glowing blue wave reaching a translucent wall, with a smaller faint wave continuing on the other side',
  'sn1-sn2': 'Two ball-and-stick organic molecules close together, one small sphere approaching from behind as another leaves',
  'crystal-structures': 'Three cubic crystal unit cells made of metallic spheres and thin rods, side by side',
  'immunology': 'Y-shaped antibodies attaching to the surface of a round spiky virus particle',
  'supply-demand': 'A brass balance scale with crates of fruit on one side and a stack of plain gold coins on the other, in balance',
  'gothic-architecture': 'A scale model of a Gothic cathedral cut open to show ribbed vaults, pointed arches and flying buttresses',
  'memory-brain': 'A translucent human brain model with the small curved hippocampus deep inside glowing warm orange',
  'soil-profile': 'A tall block of earth cut cleanly to show dark topsoil with grass and roots, lighter subsoil and broken rock below',
  'damped-oscillator-sim': 'A metal block hanging from a coiled steel spring inside a clear cylinder of liquid, on a laboratory stand',
};

const value = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const only = value('--only')?.split(',');
const redraw = process.argv.includes('--redraw');
const folder = new URL('../public/quickstarts/', import.meta.url);
mkdirSync(folder, { recursive: true });

const todo = QUICKSTART_TEMPLATES.filter(
  ({ slug }) => (!only || only.includes(slug)) && (redraw || !existsSync(new URL(`${slug}.webp`, folder))),
);
const missing = QUICKSTART_TEMPLATES.filter(({ slug }) => !PICTURES[slug]);
if (missing.length) throw new Error(`No picture description for: ${missing.map((m) => m.slug).join(', ')}`);

const [found] = await gatewayQuery([
  {
    sql: `SELECT tenant_id, id FROM users WHERE email = ? LIMIT 1`,
    params: [value('--as') ?? ''],
  },
]);
const [tenantId, userId] = (found?.rows?.[0] ?? []) as string[];
if (!tenantId || !userId) throw new Error('Give the email of an existing account with --as.');
const ai = aiConfig({ AI_JOBS: process.env.AI_JOBS }, { tenantId, userId }, { checkBalance: false });
if (!ai) throw new Error('AI is off (AI_JOBS=off).');

let failed = 0;
for (const [n, { slug }] of todo.entries()) {
  const started = Date.now();
  try {
    const result = await runAiJob<{ base64?: string }>(
      ai,
      { type: 'image', prompt: `${PICTURES[slug]}. ${STYLE}`, size: '1024x576' },
      240_000,
    );
    if (!result.base64) throw new Error('no picture came back');
    const picture = await sharp(Buffer.from(result.base64, 'base64'))
      .resize(640, 360, { fit: 'cover', position: 'attention' })
      .webp({ quality: 80, effort: 6, smartSubsample: true })
      .toBuffer();
    writeFileSync(new URL(`${slug}.webp`, folder), picture);
    console.log(`${n + 1}/${todo.length} ${slug} ${Math.round(picture.length / 1024)} KB in ${Math.round((Date.now() - started) / 1000)}s`);
  } catch (error) {
    failed++;
    console.warn(`${n + 1}/${todo.length} ${slug} failed: ${(error as Error).message}`);
  }
}
console.log(`Finished: ${todo.length - failed} drawn, ${failed} failed.`);
process.exit(failed ? 1 : 0);
