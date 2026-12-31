/** Stable workshop v1. Saved positions correspond to the trainer's 44-slide deck. */
export const pathway = 'creating-v1.0.0';
export const version = pathway.slice('creating-'.length);
export const workshopTitle = 'Creating on LessonCloud';
export const sessions = [
  [1, '09:30', 30, 'Be the student'],
  [8, '10:00', 45, 'Our mission'],
  [12, '11:00', 60, 'How we teach'],
  [16, '12:00', 45, '3D, AR, VR and MR'],
  [20, '13:30', 90, 'Create a labelled model'],
  [24, '15:15', 60, 'Change a simulation'],
  [27, '16:15', 30, 'Plan tomorrow’s lesson'],
  [28, '09:30', 30, 'Recall and brief swap'],
  [30, '10:00', 60, 'Build a simulation'],
  [31, '11:15', 30, 'Write a clear request'],
  [33, '11:45', 75, 'Build a lesson'],
  [36, '13:45', 60, 'Improve and review'],
  [37, '15:00', 75, 'Practise teaching'],
  [38, '16:15', 30, 'Share and commit'],
] as const;
export const dayTwo = 28;
export const recall = [
  ['Which comes first in a hook?', 'A prediction', 'A definition', 'The answer'],
  ['Which view best checks label visibility?', 'The author’s desk', 'The back row', 'A zoomed screenshot'],
  [
    'Which activity is a teach-back?',
    'Reading notes',
    'Watching a video',
    'Explaining a result to a partner',
  ],
  ['What should change in a controlled comparison?', 'Every setting', 'One variable', 'The entire model'],
  [
    'What should you check before sharing a model?',
    'Its licence and attribution',
    'Only the file size',
    'Only the colour',
  ],
] as const;
export const recallKey = ['1', '2', '3', '2', '1'];

export type Frame = {
  title: string;
  body: string;
  fields?: readonly string[];
  checks?: readonly string[];
  choices?: readonly string[];
  activity?: 'sort' | 'circuit' | 'recall' | 'earth' | 'timer' | 'plan';
  link?: readonly [string, string];
};

export const frames: Frame[] = [
  {
    title: 'What will you teach?',
    body: 'Sit with four colleagues who teach a similar level. Choose a real class for this workshop. You’ll return to the same students and topic throughout both days.',
    fields: ['Subject and teaching level', 'A topic your students find difficult'],
  },
  {
    title: 'Three things to take home',
    body: 'Build a model with three questions, a simulation that students can change, and a reviewed lesson you have taught to peers. Which will stretch you most?',
    choices: ['Labelling a model', 'Building a simulation', 'Teaching a 3D lesson'],
  },
  {
    title: 'Make time to practise',
    body: 'Each day has six working hours. About seven hours across the workshop are for making and teaching. Keep your Academy tab open while you work in LessonCloud.',
    checks: ['I can open my LessonCloud workspace', 'I know who I’ll work with'],
    link: ['Open workspace', '/workspace'],
  },
  {
    title: 'Start in the student’s seat',
    body: 'For the next few minutes, put your lesson plan aside. Notice what makes you curious, where you hesitate and when the model changes your mind.',
  },
  {
    title: 'Which wall is thicker?',
    body: 'Before the trainer turns the heart model, predict which ventricle has the thicker muscular wall. Write a reason before seeing the answer.',
    choices: ['Left ventricle', 'Right ventricle', 'Both are equal'],
    fields: ['My prediction and reason'],
  },
  {
    title: 'Follow the two routes',
    body: 'The right ventricle pumps to the lungs. The left pumps through the body at higher pressure. Locate the thicker wall on the model. Explain the difference to a partner.',
    fields: ['What evidence supports or changes your prediction?'],
  },
  {
    title: 'Take the idea further',
    body: 'Imagine a giraffe standing with its head high above its heart. Discuss what that distance means for pumping blood. Name the moment that made you reconsider your first idea.',
    fields: ['One question I would ask next'],
  },
  {
    title: '3D in Every Classroom',
    body: 'Think about a diagram, a technical word or an object students cannot see clearly. Where does understanding break down in your own classroom or lecture hall?',
    fields: ['One barrier my students face'],
  },
  {
    title: 'Put the question first',
    body: 'Choose one explanation you normally give. Turn it into a question students could answer by rotating, comparing or taking apart a model.',
    fields: ['My opening question'],
  },
  {
    title: 'Choose your teaching language',
    body: 'Think about a term students understand in everyday language but struggle to use in a textbook. Pair it with a visible part or movement.',
    fields: ['Teaching language and a term to show visually'],
  },
  {
    title: 'Try a language swap',
    body: 'One partner explains an idea for two minutes in a language the other knows less well. Repeat with a visual model. Compare which parts still need words.',
    fields: ['What did the model make clearer?'],
  },
  {
    title: 'Four parts of a lesson',
    body: 'In a 40-minute session, spend 5 minutes on a hook, 20 exploring, 10 on students teaching back and 5 checking understanding. The teach-back happens in class.',
  },
  {
    title: 'Sort the lesson',
    body: 'Match each classroom action to its purpose. Use every phase once.',
    activity: 'sort',
  },
  {
    title: 'Read the evidence carefully',
    body: 'Look at the trainer’s research chart. Each comparison uses different studies, learners and tasks. Choose a finding you would want to test in your own setting.',
    fields: ['What student work would show an improvement?'],
  },
  {
    title: 'Test learning, not excitement',
    body: 'A student might enjoy a headset and still struggle to explain the concept. Decide what you would ask after the device is put away.',
    fields: ['A question students can answer without the model'],
  },
  {
    title: 'One object, four views',
    body: 'Rotate a screen model in 3D. Place it on a real desk in AR. A headset can blend a model into the room in mixed reality or replace the surroundings in VR.',
    choices: ['Screen-based 3D', 'Phone or tablet AR', 'Headset VR', 'Mixed reality demonstration'],
  },
  {
    title: 'Check the room',
    body: 'Count usable screens and devices. Test your model on the actual hardware. Have a screen-based alternative for anyone who cannot use a headset.',
    fields: ['Device plan and accessible alternative'],
    link: ['Read the device guide', '/docs/vr-and-ar'],
  },
  {
    title: 'Who gets a turn?',
    body: 'For a group of 40, compare a shared screen with a phone passed between five people and a single headset. Assign an observation task to people waiting for a turn.',
    fields: ['What will the observers do?'],
  },
  {
    title: 'Rotate through stations',
    body: 'Spend eight minutes at each available station. With two stations, spend twelve minutes at each. Use only shareable models in AR and end sharing afterwards.',
    checks: ['I explored a model from more than one angle', 'I chose a setup that will work with my class'],
  },
  {
    title: 'Pick your level of challenge',
    body: 'Start by turning a practice model. Next, find one for your topic and add three labels. If you finish early, correct an AI label or add a find-the-part question.',
    choices: ['Practice model first', 'My own model', 'Extend a labelled model'],
  },
  {
    title: 'Find the right model',
    body: 'Try the controls in 3D Model Lab. Search the library for your topic. Choose a model whose important features can be seen without a long explanation.',
    fields: ['Model title and source'],
    link: ['Open 3D Model Lab', '/workspace/model-lab'],
  },
  {
    title: 'Five checks before teaching',
    body: 'Compare the model with a trusted course source. Fix problems or choose another model before continuing.',
    checks: [
      'Facts match my source',
      'Detail fits the class level',
      'I can explain what is out of scale',
      'The back row can see the key parts',
      'I checked the licence and credited the creator',
    ],
  },
  {
    title: 'Give each label a question',
    body: 'Explore the Earth cutaway, then add three question labels to your own model. Check each pin and save the model in your library.',
    activity: 'earth',
    fields: ['First label and question', 'Second label and question', 'Third label and question'],
    checks: ['I saved my labelled model'],
    link: ['Open 3D Model Lab', '/workspace/model-lab'],
  },
  {
    title: 'Three types of models',
    body: 'Static models show how gears fit together. Animated models show the gears turning in a set sequence. Simulated models let you change the speed of one gear and see how fast the other turns. What would you ask students to predict?',
    fields: ['When I change … students should see …'],
  },
  {
    title: 'Change the circuit',
    body: 'Predict what will happen when resistance doubles at a fixed voltage. Change one slider, then open the switch. Compare the current with your prediction.',
    activity: 'circuit',
    fields: ['Prediction and observed result'],
  },
  {
    title: 'Check the numbers',
    body: 'Set the closed circuit to 6 V and 20 Ω. Calculate current using I = V ÷ R and compare it with the reading. Try one change in Scene Builder and test it yourself.',
    activity: 'circuit',
    fields: ['What did you change and how did you verify it?'],
    link: ['Open Scene Builder', '/workspace/scene-builder'],
  },
  {
    title: 'Write tomorrow’s lesson brief',
    body: 'Bring your topic and barrier together. Choose one outcome you can check during a single class.',
    fields: [
      'Topic, level and class size',
      'Minutes and language',
      'One learning outcome',
      'Opening question',
      'Likely misconception',
      'Model or simulation',
      'How I will check understanding',
    ],
  },
  {
    title: 'Swap yesterday’s brief',
    body: 'Read your partner’s brief. Ask what a lesson planner would still have to guess. Make one specific improvement before building.',
    fields: ['One change after peer feedback'],
  },
  {
    title: 'Recall Day 1',
    body: 'Answer from memory. You’ll see these questions again at the end of the workshop.',
    activity: 'recall',
  },
  {
    title: 'Build your own simulation',
    body: 'Describe one control and one observable change. Test low, middle and high settings. For arts or humanities, design a scene with three viewpoints instead. Save it to your library.',
    fields: ['Saved simulation or scene name', 'Three settings or viewpoints and what happened'],
    checks: ['I saved my tested scene or simulation'],
    link: ['Build a scene', '/workspace/scene-builder'],
  },
  {
    title: 'What must the planner guess?',
    body: 'Compare “Teach photosynthesis” with your brief. Identify the missing audience, time, language and goal. Rewrite your request so a colleague could teach from it.',
    fields: ['My revised lesson request'],
  },
  {
    title: 'Decide what stays yours',
    body: 'Review the draft as the subject expert. Choose one claim to verify and one question students should answer before seeing an explanation.',
    fields: ['A decision I will make myself'],
  },
  {
    title: 'Build in six steps',
    body: 'Allow 10 minutes for your request, 15 for format, 5 for audience, 10 for models, 20 for the outline and 15 for the draft. Start from your peer-reviewed brief.',
    checks: ['I set the goal, format and audience', 'I selected the model or scene'],
    link: ['Open lesson planner', '/workspace/lessons?create=1'],
  },
  {
    title: 'Budget your class time',
    body: 'Set the length of the session. Split the minutes between the four parts. Give students a chance to speak early.',
    activity: 'plan',
  },
  {
    title: 'Pitch it at the right level',
    body: 'A primary class could name Earth’s layers. A senior class might explain a circuit. A university group might identify where an engine model fails. Confirm the outline and generate your draft.',
    fields: ['Draft lesson title and student task'],
    link: ['Open my lessons', '/workspace/lessons'],
  },
  {
    title: 'Review as a student',
    body: 'Read the lesson aloud. Replace one explanation with an activity. For another language, ask a colleague who uses it to review the wording.',
    checks: [
      'I checked facts and answers',
      'I tested the simulation or scene',
      'I checked credits, licences and labels',
      'I read the lesson aloud',
    ],
    fields: ['What changed during review?'],
    link: ['Review my lesson', '/workspace/lessons'],
  },
  {
    title: 'Teach for ten minutes',
    body: 'In groups of five, take turns teaching for ten minutes and gathering feedback for five. Start with your hook. Capture the feedback you received without names.',
    activity: 'timer',
    fields: ['I had to think when …', 'I was lost when …', 'Next time, try …'],
  },
  {
    title: 'Choose your class and date',
    body: 'Use Review & share to choose who can see your lesson. Record when you intend to teach it. Your certificate is issued when you finish Day 2. Classroom follow-up is optional.',
    fields: ['Reviewed lesson title', 'Class or course', 'Planned teaching date'],
    checks: ['I reviewed the lesson and chose its audience'],
    link: ['Open my lessons', '/workspace/lessons'],
  },
  {
    title: 'Meet LessonCloud Pioneers',
    body: 'Educators can volunteer to test new tools and give feedback. Joining Pioneers is separate from this workshop and is not a certificate requirement.',
  },
  {
    title: 'Explore early access',
    body: 'Pioneers can try new features, meet other educators and share classroom feedback. See the current benefits before deciding whether to apply.',
    link: ['See Pioneer benefits', '/pioneers'],
  },
  {
    title: 'Keep control of your work',
    body: 'Pioneer applications require a teaching profile and a public Discover lesson. You can keep your workshop lesson private and still finish this pathway.',
    choices: ['Keep my lesson private', 'Share with selected learners', 'Consider publishing on Discover'],
  },
  {
    title: 'Understand publishing rewards',
    body: 'Public lessons may qualify for credit refills after a holding period. Check the current policy and confirm you have rights to share the materials first.',
    link: ['Review the credit policy', '/pricing'],
  },
  {
    title: 'What will you teach first?',
    body: 'Share your next teaching date with your group. Repeat the five questions and record what you will take away from the workshop.',
    activity: 'recall',
    fields: ['One thing I will use and one suggestion for the workshop'],
  },
  {
    title: 'Finish your pathway',
    body: 'The trainer’s final slide lists the research sources. Revisit one finding after your first class. You can return in two and six weeks to compare what you expected with what students did.',
    checks: [
      'I completed both days and practised teaching my reviewed lesson',
      'I understand that anyone with my certificate link can see my name, workshop and completion date',
    ],
  },
];

export type Answer = { text: string[]; values: string[]; checked: boolean[] };
export type Entry = Answer & { saved: string };
export type Enrolment = {
  id: string;
  name: string;
  day: number;
  records: Entry[];
  certificate: string | null;
  completed: string | null;
};
export const WORKSHOP_REWARD = 5000;
/** Where and when a hosted workshop runs, as the host entered it. */
export type WorkshopDetails = {
  institution: string;
  venue: string;
  city: string;
  country: string;
  /** YYYY-MM-DD */
  from: string;
  to: string;
  format: WorkshopFormat;
  expected: number | null;
  /** Video meeting link for online or mixed workshops. */
  meeting: string | null;
};
export const WORKSHOP_FORMATS = ['in_person', 'online', 'mixed'] as const;
export type WorkshopFormat = (typeof WORKSHOP_FORMATS)[number];
export const WORKSHOP_FORMAT_NAMES: Record<WorkshopFormat, string> = {
  in_person: 'In person',
  online: 'Online',
  mixed: 'In person and online',
};
export type Roster = {
  id: string;
  name: string;
  /** Null for workshops created before these details were asked. */
  details: WorkshopDetails | null;
  code: string;
  day: number;
  open: boolean;
  rewarded: boolean;
  attendees: {
    id: string;
    name: string;
    joined: string;
    updated: string;
    count: number;
    completed: string | null;
  }[];
};
export type Profile = {
  ready: boolean;
  trainer: boolean;
  pioneer: boolean;
  courses: Enrolment[];
  hosted: Roster[];
};
export const sortItems = [
  'Explain the result to a partner',
  'Collect one written answer from everyone',
  'Predict what will happen',
  'Turn the model and compare two views',
];
export const beats = ['Hook', 'Explore', 'Teach-back', 'Check'];
export function answerError(frame: Frame, a: Answer): string | null {
  if (
    frame.fields?.some(
      (label, i) =>
        !a.text[i]?.trim() || (label === 'Planned teaching date' && !/^\d{4}-\d\d-\d\d$/.test(a.text[i]!)),
    )
  )
    return 'Fill in each response before continuing.';
  if (frame.checks?.some((_, i) => a.checked[i] !== true)) return 'Complete each check before continuing.';
  if (frame.choices && !frame.choices.includes(a.values[0] ?? '')) return 'Choose an option.';
  if (frame.activity === 'recall' && recall.some((_, i) => !['1', '2', '3'].includes(a.values[i] ?? '')))
    return 'Answer all five questions.';
  if (
    frame.activity === 'sort' &&
    ['Teach-back', 'Check', 'Hook', 'Explore'].some((v, i) => a.values[i] !== v)
  )
    return 'Match each activity to its phase. Try again.';
  if (frame.activity === 'plan') {
    const mins = a.values.map(Number);
    if (
      mins.length !== 5 ||
      mins.some((m) => !Number.isInteger(m) || m <= 0 || m > 180) ||
      mins.slice(1).reduce((a, b) => a + b, 0) !== mins[0]
    )
      return 'Use positive whole minutes that add up to the class length.';
  }
  return null;
}
