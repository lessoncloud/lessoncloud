import { z } from 'zod';

export const flows = {
  mystery: [
    'Mystery → reveal',
    'Pose a puzzle',
    'Predict the answer',
    'Uncover clues',
    'Explain the idea',
    'Explain to a partner',
    'Reveal the answer',
    'Apply to a new case',
  ],
  story: [
    'Story → problem → solution',
    'Meet the people',
    'Define the problem',
    'Interpret evidence',
    'Examine new evidence',
    'Explain the concept',
    'Choose a response',
    'Revisit the story',
  ],
  visual: [
    'Visual model → build the explanation',
    'See the whole system',
    'Name key parts',
    'Build one stage',
    'Complete the model',
    'Connect the parts',
    'Change one condition',
    'Recreate from memory',
  ],
  claim: [
    'Claim → test → revise',
    'State a claim',
    'Take a position',
    'Test the evidence',
    'Compare interpretations',
    'Examine another source',
    'Revise the claim',
    'Transfer the reasoning',
  ],
} as const;
export const flowSchema = z.object({
  kind: z.enum(['mystery', 'story', 'visual', 'claim']),
  objective: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(80),
  /** School class 6–8, school class 9–12, or college and university. */
  band: z.enum(['6–8', '9–12', 'higher']),
});
export type FlowSettings = z.infer<typeof flowSchema>;
export function suggestFlow(topic: string): FlowSettings['kind'] {
  if (/claim|debate|hypothesis|evidence|policy/i.test(topic)) return 'claim';
  if (/history|community|decision|crisis|civil|revolution/i.test(topic)) return 'story';
  if (/system|cycle|structure|anatomy|mechanism|model/i.test(topic)) return 'visual';
  return 'mystery';
}

const directions = {
  mystery: [
    'Show an unexpected result; conceal its cause.',
    'Record a prediction before giving clues.',
    'Uncover one clue at a time.',
    'Connect the strongest clue to the mechanism.',
    'Partners take turns explaining the mechanism.',
    'Reveal the cause and revisit predictions.',
    'Predict what happens in a different setting.',
  ],
  story: [
    'Introduce someone facing a choice.',
    'Describe the constraint that makes the choice difficult.',
    'Ask what the first piece of evidence suggests.',
    'Introduce evidence that complicates the first interpretation.',
    'Connect the evidence to a governing principle.',
    'Choose an action and defend it to a partner.',
    'Return to the opening choice and explain its likely consequence.',
  ],
  visual: [
    'Show the whole system and orient the class.',
    'Point to each key term on the same diagram.',
    'Trace one change at a time.',
    'Hide one label or step for students to complete.',
    'Trace a causal connection between two parts.',
    'Change one condition and predict its effect.',
    'Hide the model. Students reconstruct it from memory.',
  ],
  claim: [
    'Offer a specific claim students can test.',
    'Invite an initial position and one reason.',
    'Display one observation that bears on the claim.',
    'Compare two interpretations of that observation.',
    'Add a contrasting case or independent source.',
    'Revise or retain the claim and cite the decisive evidence.',
    'Test the revised reasoning on a new case.',
  ],
};
export function flowSummary(flow: FlowSettings, topic: string, index: number) {
  const scaffold =
    flow.band === '6–8'
      ? 'Use a familiar example, one short sentence and an everyday label.'
      : flow.band === 'higher'
        ? 'Use discipline terms, a real case or data, and ask where the model or theory breaks down.'
        : 'Use precise terms and a contrasting case. Ask which assumption limits the explanation.';
  const response = [
    'Discuss as a class',
    'Write or say a prediction',
    'Describe the evidence aloud',
    'Sketch or label on paper',
    'Explain to a partner',
    'Write or share a reason',
    'Explain independently',
  ][index];
  return [
    directions[flow.kind][index],
    topic.slice(0, 50) + ' · ' + flow.subject.slice(0, 30) + '.',
    scaffold,
    'Visual: isolate one feature linked to ' + flow.objective.slice(0, 60) + '.',
    response + '.',
  ].join(' ');
}
