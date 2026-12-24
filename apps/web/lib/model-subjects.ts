// The public MSS listing supplies titles but no subject tags.
export const subjects = [
  [
    'Space',
    /\b(mars|rockets?|planets?|solar system|astronomy|galaxy|moon|saturn|jupiter|satellite)\b/i,
  ],
  [
    'Anatomy',
    /pancreas|brain|nervous system|digestive|respiratory system|excretory|limb|heart|skeleton|human body|kidney|lungs?/i,
  ],
  [
    'Biology',
    /\bcells?\b|cellular|dna|chloroplast|blood|bacteria|virus|neuron|animal|photosynthesis|lizard|crab|spider|jellyfish|starfish|pine cone|mushroom|moss|fern|leptinotarsa|wasp|moth|butterfly|bee|hippo/i,
  ],
  [
    'Physics & chemistry',
    /atom|orbital|molecule|gravity|electric|circuit|chemical|cern|magnet|electrostatic|pendul|pendalam|battery|bulb/i,
  ],
  [
    'Engineering',
    /engine|motor|turbine|piston|train|power plant|helicopter|robot|uav|f-16|oil rig|car\b|viking line|suzuki|ak 47/i,
  ],
] as const;
export function subject(title: string) {
  return subjects.find(([, pattern]) => pattern.test(title))?.[0] ?? 'Other';
}
