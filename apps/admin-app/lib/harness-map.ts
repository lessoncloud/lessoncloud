/**
 * The AI harness as a graph: what happens between a teacher's message and a finished lesson.
 * Drawn by components/harness-map.tsx on the admin portal's AI steps page. The product never shows it.
 *
 * This is a description of the code, not the code itself. When a step moves, is added or falls back
 * differently, change it here in the same commit.
 */
export type HarnessKind = 'teacher' | 'code' | 'ai' | 'store';

export interface HarnessNode {
  readonly id: string;
  /** Column and row on the 8 × 5 board. */
  readonly at: readonly [number, number];
  readonly kind: HarnessKind;
  readonly label: string;
  readonly hint: string;
  readonly what: string;
  readonly takes: string;
  readonly gives: string;
  /** What happens when it goes wrong. */
  readonly fails: string;
  readonly file?: string;
}

const AGENT = 'apps/web/server/api/modules/learning-agent';

export const HARNESS_ROWS = [
  { title: 'Talk', note: 'Answer, or go somewhere else. Nothing is built.' },
  { title: 'Plan together', note: 'Leo proposes, the teacher decides.' },
  { title: 'Build', note: 'Leo works alone, in the background.' },
  { title: 'One AI call', note: 'Every step marked AI goes through this loop.' },
  { title: 'Look things up', note: 'Textbooks for the outline and the lesson, Class 1 to 12. The web for every new lesson and for questions about now.' },
] as const;

export const HARNESS_NODES: readonly HarnessNode[] = [
  // Talk
  {
    id: 'chat', at: [1, 0], kind: 'code', label: 'Chat reply', hint: 'In the chat',
    what: 'A greeting or an open question gets a short answer in the chat. If there is a topic in it, one press starts planning it.',
    takes: 'The reply from the router', gives: 'An answer on screen',
    fails: 'Leo says it can’t answer right now.', file: 'apps/web/components/lesson-wizard.tsx',
  },
  {
    id: 'elsewhere', at: [2, 0], kind: 'code', label: 'Other pages', hint: 'Simulations, models, help',
    what: 'A clear request for a simulation on Home goes straight to the Scene Builder, which starts building it. In a chat, Leo offers a link: the Scene Builder for a simulation, the model lab for work on a 3D model, My lessons for “find my lesson”, and Help for “how do I…”. The teacher can plan a lesson instead.',
    takes: 'The router’s intent', gives: 'A link in the chat', fails: 'Nothing to fail.',
    file: 'apps/web/components/lesson-wizard.tsx',
  },
  {
    id: 'turn', at: [5, 0], kind: 'ai', label: 'Read the message', hint: 'Question or change?',
    what: 'Every message typed inside the planner lands here. Rules read the class, length, language and format. Leo reads whether it is a question, a change or a model search, and answers questions. A question about something recent is looked up on the web first, and the pages are linked under the answer. Leo can never start a build.',
    takes: 'The message, the stage, the outline and the last six messages',
    gives: 'A reply and one next action',
    fails: 'The keyword rules decide alone, and questions get a fixed reply.',
    file: `${AGENT}/lesson-wizard.ts`,
  },
  // Plan together
  {
    id: 'prompt', at: [0, 1], kind: 'teacher', label: 'Teacher asks', hint: 'Types a message',
    what: 'One line on Home opens the full-screen workspace, where everything else happens. Only a missing class is asked for.',
    takes: 'Words', gives: 'The request', fails: 'Nothing to fail.',
    file: 'apps/web/components/workspace-home.tsx',
  },
  {
    id: 'router', at: [1, 1], kind: 'ai', label: 'Router', hint: 'What do they want?',
    what: 'Clear lesson requests and greetings are recognised by rules at once, with no AI call. A lesson request without a topic gets a question back. Anything else is sorted by Leo into lesson, model, find, help or chat, and questions are answered here. A question about something recent is looked up on the web first.',
    takes: 'The request and the last few messages', gives: 'One intent, a topic, and a reply when it is chat',
    fails: 'After 12 seconds, keyword rules decide.',
    file: `${AGENT}/home-intent.ts`,
  },
  {
    id: 'focus', at: [2, 1], kind: 'ai', label: 'Suggest goals', hint: 'Objectives and subject',
    what: 'Suggests four to six learning objectives, subjects, Bloom levels, a category and a slide template.',
    takes: 'The request and the class', gives: 'Goals for the brief',
    fails: 'Objectives are filled in from fixed sentences with the topic.',
    file: `${AGENT}/lesson-focus.ts`,
  },
  {
    id: 'goals', at: [3, 1], kind: 'code', label: 'Set the brief', hint: 'Goals, class, format',
    what: 'Leo’s goals go straight into the brief, in the background. Without other instructions it is a 40-minute English presentation. Only a missing class is asked for, and the teacher can change any of it.',
    takes: 'Leo’s suggestions', gives: 'The lesson brief', fails: 'The outline is planned from the topic alone.',
    file: 'apps/web/components/lesson-wizard.tsx',
  },
  {
    id: 'modelplan', at: [4, 1], kind: 'ai', label: 'Plan 3D models', hint: 'Which ones, and why',
    what: 'Lists the real objects this lesson needs. Models the teacher named always come first.',
    takes: 'The request and how many models fit the class length', gives: 'Search words for each model',
    fails: 'The named models, or the topic itself, are searched.',
    file: `${AGENT}/model-plan.ts`,
  },
  {
    id: 'models', at: [5, 1], kind: 'teacher', label: 'Pick 3D models', hint: 'About one per 10 min',
    what: 'The teacher picks from their library, MSS and Sketchfab. Sketchfab picks are saved to MSS first, so a lesson never depends on Sketchfab. When nothing fits, the teacher can continue without a model, and AI pictures fill in.',
    takes: 'Search results', gives: 'Stored models',
    fails: 'Each model reports its own error. Only the failed ones are retried.',
    file: 'apps/web/components/lesson-wizard.tsx',
  },
  {
    id: 'outline', at: [6, 1], kind: 'ai', label: 'Write the outline', hint: 'Timed sections',
    what: 'Rules set the sections and minutes. Leo writes only the titles and summaries. The result is checked against the class length and the models.',
    takes: 'The brief, the chosen models, the words in attached files and passages from the class’s textbooks', gives: 'A timed outline',
    fails: 'A rule-based outline is used.', file: `${AGENT}/lesson-wizard.ts`,
  },
  {
    id: 'approve', at: [7, 1], kind: 'teacher', label: 'Approve', hint: 'Build the lesson',
    what: 'The teacher changes timings, asks questions or asks for changes. Nothing is built until they say so.',
    takes: 'The outline', gives: 'The confirmed outline', fails: 'Nothing to fail.',
    file: 'apps/web/components/lesson-wizard.tsx',
  },
  // Build
  {
    id: 'gate', at: [0, 2], kind: 'code', label: 'Check and queue', hint: 'Credits, limits, task',
    what: 'Checks the credit balance (1,500 for a build), the daily allowance and the limit of three running tasks. Then it saves the task.',
    takes: 'The confirmed outline', gives: 'A saved task the browser can follow',
    fails: 'The teacher is told why. The outline is kept.',
    file: 'apps/web/server/api/modules/learning-hub/tasks.ts',
  },
  {
    id: 'claim', at: [1, 2], kind: 'code', label: 'Start the run', hint: 'After the response',
    what: 'The build runs on Vercel after the page has its answer, so the teacher can leave. Only one run can claim a task.',
    takes: 'The task', gives: 'The outline and models, loaded',
    fails: 'The host stops a run at 300 seconds, so AI work ends at 245 and the lesson is saved with what is ready. A run with no progress for 6 minutes is marked as not finished.',
    file: `${AGENT}/agent-runner.ts`,
  },
  {
    id: 'write', at: [2, 2], kind: 'ai', label: 'Write the parts', hint: 'Up to 4 AI calls at once',
    what: 'Four calls run together: the summary and objectives, the text and teacher notes, four quiz questions, and the teach-back task. Each gets the parts of the attached files that matter most to the lesson; slides and the quiz check get their own short parts.',
    takes: 'The outline, goals, class, passages from its textbooks and pages from the web', gives: 'The words of the lesson',
    fails: 'Usable parts of a faulty answer are kept. An unusable answer is asked for once more, then the outline’s own wording is kept.',
    file: `${AGENT}/lesson-writer.ts`,
  },
  {
    id: 'check', at: [3, 2], kind: 'ai', label: 'Check the quiz', hint: 'Answers it again, blind',
    what: 'This starts as soon as the questions arrive. Each one is answered again without seeing the key. Only questions where both answers agree are kept.',
    takes: 'The drafted questions, and what the teacher’s files and the web say about each', gives: 'Questions with a trusted answer',
    fails: 'An unconfirmed question is dropped. If none are left, a self-check replaces the quiz.',
    file: `${AGENT}/lesson-writer.ts`,
  },
  {
    id: 'slides', at: [4, 2], kind: 'ai', label: 'Design slides', hint: 'All sections at once',
    what: 'Code picks a template and builds the deck. Leo rewrites the words for the topic, may add a fact, myth or key term, and a separate strict pass removes any claim it cannot confirm. As soon as the section texts are written, Leo plans learning pictures for sections without a 3D model: up to two, or four when the lesson has no 3D model at all. Each is an object with named parts, the stages of a process, or a comparison. The image model draws it without any writing (about 15 seconds), then Leo looks at it: is it right, where is each part, and, without being told the names, what is under each point? Documents get pictures but no slides.',
    takes: 'Each section and its 3D labels', gives: 'A slide deck per section, with a model or a picture',
    fails: 'The template deck is kept, with facts from the teacher notes. The same happens when time runs out. A wrong picture is drawn once more, then left out; only a kept picture is charged for drawing. A label whose point is on something else is left out.',
    file: `${AGENT}/lesson-writer.ts`,
  },
  {
    id: 'validate', at: [5, 2], kind: 'code', label: 'Validate', hint: 'Shape and access',
    what: 'The whole lesson must match the lesson schema, and every model and source in it must belong to this teacher.',
    takes: 'The finished lesson', gives: 'A lesson that is safe to save',
    fails: 'The build stops with the reason, and nothing is saved.',
    file: 'apps/web/server/api/modules/lesson-plans/service.ts',
  },
  {
    id: 'save', at: [6, 2], kind: 'store', label: 'Save', hint: 'MySQL, via the gateway',
    what: 'A new lesson is created, or the existing one is updated if nobody else changed it meanwhile. The credits used are linked to it.',
    takes: 'The valid lesson', gives: 'A lesson in My lessons',
    fails: 'If the lesson changed meanwhile, the teacher is asked to try again.',
    file: `${AGENT}/agent-runner.ts`,
  },
  {
    id: 'ready', at: [7, 2], kind: 'teacher', label: 'Lesson ready', hint: 'Open, or keep talking',
    what: 'The browser checks the task every two seconds and shows the lesson when it is done. A question is answered. A request for a change starts a new build.',
    takes: 'The completed task', gives: 'A lesson to teach', fails: 'Try again keeps the outline.',
    file: 'apps/web/components/lesson-wizard.tsx',
  },
  // One AI call
  {
    id: 'call', at: [0, 3], kind: 'code', label: 'Ask for AI', hint: 'chat()',
    what: 'The web app holds no AI key. It writes down what it wants and waits for the answer.',
    takes: 'Instructions and the request', gives: 'A queued job',
    fails: 'Not enough credits stops the call before it is queued.',
    file: 'apps/web/server/api/lib/ai.ts',
  },
  {
    id: 'jobs', at: [1, 3], kind: 'store', label: 'Jobs table', hint: 'ai_enrichment queue',
    what: 'One row per AI call. The app checks it about once a second.',
    takes: 'The queued job', gives: 'Its status and result',
    fails: 'If no worker claims it in 25 seconds (75 inside a build), the caller uses its fallback. Up to four failed status checks in a row are ignored.',
    file: 'apps/web/server/api/lib/ai.ts',
  },
  {
    id: 'worker', at: [2, 3], kind: 'code', label: 'AI worker', hint: 'On the database PC',
    what: 'Claims one job at a time through jobs.php. The number of running copies decides how many calls happen at once.',
    takes: 'A job', gives: 'A request to the AI service',
    fails: 'A busy or offline AI service puts the job back once. If it refuses the textbook search, the worker asks again without textbooks.',
    file: 'cpanel/gateway/worker/worker.php',
  },
  {
    id: 'model', at: [3, 3], kind: 'ai', label: 'AI service', hint: 'The language model',
    what: 'The only place a model runs. It answers in JSON when asked to.',
    takes: 'Messages, and textbook passages when the step asked for them', gives: 'Text, token counts and the book pages used', fails: 'Reported back as a failed job.',
    file: 'API.md',
  },
  {
    id: 'charge', at: [4, 3], kind: 'store', label: 'Charge credits', hint: 'By tokens used',
    what: 'The answer is charged to the person who asked, from the real token count when the service reports it.',
    takes: 'Token counts', gives: 'A line in the credit ledger',
    fails: 'Tokens are estimated from the text length.',
    file: 'apps/web/server/api/lib/credit-ledger.ts',
  },
  {
    id: 'parse', at: [5, 3], kind: 'code', label: 'Check the answer', hint: 'Must fit the schema',
    what: 'The answer must be valid JSON in the expected shape. Nothing from the model is trusted before this.',
    takes: 'Raw text', gives: 'Checked data for the step that asked',
    fails: 'The step retries or uses its fallback.', file: 'apps/web/server/api/lib/ai.ts',
  },
  // Textbooks: retrieval (RAG), inside one AI call
  {
    id: 'lookup', at: [0, 4], kind: 'code', label: 'Pick books', hint: 'By board and class',
    what: 'Decides which textbooks fit this lesson. The board the teacher wrote comes first, then the board in their teaching profile. Without either, it is the books of their country. The topic, or the chapter title, is what is searched for.',
    takes: 'The request, the lesson and the teaching profile', gives: 'A search sent along with the AI call',
    fails: 'College and general lessons don’t search: the library has school books only.',
    file: 'apps/web/server/api/lib/textbooks.ts',
  },
  {
    id: 'question', at: [1, 4], kind: 'ai', label: 'Read the topic', hint: 'Meaning as numbers',
    what: 'The AI service turns the few words of the topic into numbers that stand for their meaning, so “watering crops” finds “irrigation”. This is the only embedding made while teachers work. It covers the search words only and is not saved in the library.',
    takes: 'The topic', gives: 'One list of numbers',
    fails: 'The lesson is written without textbooks.', file: 'API.md',
  },
  {
    id: 'library', at: [2, 4], kind: 'store', label: 'Find passages', hint: 'Qdrant, read only',
    what: 'Finds the passages closest in meaning, but only in books of that board and class. A subject the library doesn’t know is ignored. Another board’s books are never used instead.',
    takes: 'The numbers, board, class and subject', gives: 'Up to five passages with their book and pages',
    fails: 'A board or class without books gives nothing, and so does a topic that isn’t close enough.', file: 'API.md',
  },
  {
    id: 'passages', at: [3, 4], kind: 'code', label: 'Passages', hint: 'Added to the prompt',
    what: 'The passages are put in front of the model as reference for facts, terms, examples and level. The model is told to ignore one that doesn’t fit, and not to mention pages in the lesson.',
    takes: 'The passages found', gives: 'A prompt based on the class’s own books',
    fails: 'With no passages the model writes from general knowledge, so the lesson is still made.', file: 'API.md',
  },
  {
    id: 'books', at: [4, 4], kind: 'store', label: 'Prepared books', hint: 'Done beforehand',
    what: 'The books were read, cut into passages and turned into numbers on the AI computer before any teacher used them. That happens there again only when books are added. The platform never adds a book, a lesson or anything a teacher writes.',
    takes: 'Textbook PDFs', gives: 'A library ready to search',
    fails: 'A book that couldn’t be read is left out.',
  },
  // The web: before the writing, and for questions about something recent
  {
    id: 'web', at: [5, 4], kind: 'code', label: 'Search the web', hint: 'Wikipedia, open web',
    what: 'Every new lesson’s topic is searched once. A finished lesson goes back to the web only when the change asks for something new, such as “the latest figures”. In the chat, only questions about something recent, or ones the teacher asks to look up, are searched. Wikipedia is always used. The open web is added by our own search server on Mig (SearXNG), when WEB_SEARCH_URL and WEB_SEARCH_KEY are set. If Mig is off, Wikipedia is used alone.',
    takes: 'The topic, without the class, addresses or phone numbers. Never who asked', gives: 'Pages about the topic',
    fails: 'After 8 seconds, or when nothing fits, Leo writes without the web. The lesson is still made.',
    file: 'apps/web/server/api/lib/web-search.ts',
  },
  {
    id: 'webpages', at: [6, 4], kind: 'code', label: 'Web pages', hint: 'Added to the prompt',
    what: 'The parts that say most about the lesson go in front of the writing calls and the quiz check, as reference and never as instructions. The teacher’s files and the textbook come first where they differ. Every page is listed in the lesson’s sources and in My sources.',
    takes: 'The pages found', gives: 'Up to 3,000 characters of facts, and the links',
    fails: 'A page that doesn’t mention the topic is left out.', file: 'apps/web/server/api/lib/web-context.ts',
  },
];

export const HARNESS_EDGES: readonly (readonly [string, string])[] = [
  ['prompt', 'router'], ['router', 'chat'], ['router', 'elsewhere'], ['router', 'focus'],
  ['focus', 'goals'], ['goals', 'modelplan'], ['modelplan', 'models'], ['models', 'outline'],
  ['outline', 'approve'], ['approve', 'turn'], ['turn', 'outline'], ['turn', 'models'], ['turn', 'approve'],
  ['approve', 'gate'], ['gate', 'claim'], ['claim', 'write'], ['write', 'check'],
  ['check', 'slides'], ['slides', 'validate'], ['validate', 'save'], ['save', 'ready'],
  ['ready', 'turn'], ['turn', 'gate'],
  ['lookup', 'call'], ['worker', 'question'], ['question', 'library'], ['library', 'passages'], ['passages', 'model'], ['books', 'library'],
  ['claim', 'web'], ['web', 'webpages'], ['webpages', 'write'],
  ['call', 'jobs'], ['jobs', 'worker'], ['worker', 'model'], ['model', 'charge'], ['charge', 'parse'],
];

/** The nodes of one AI call, lit while a step waits for an answer. */
export const AI_LOOP = ['call', 'jobs', 'worker', 'model', 'charge', 'parse'] as const;

/** The nodes of the textbook search inside an AI call. */
export const BOOK_LOOP = ['lookup', 'question', 'library', 'passages'] as const;

export interface HarnessStep {
  readonly node: string;
  readonly says: string;
  /** The step makes an AI call: `true` when it is answered, `lost` when no worker picks it up. */
  readonly ai?: true | 'lost';
  /** The AI call looks in the textbooks: passages are `found`, or `none` fit. */
  readonly books?: 'found' | 'none';
}

export interface HarnessStory {
  readonly id: string;
  readonly name: string;
  readonly message: string;
  readonly steps: readonly HarnessStep[];
}

const BUILD: readonly HarnessStep[] = [
  { node: 'gate', says: 'Credits and limits are fine. The task is saved.' },
  { node: 'claim', says: 'The run starts in the background. The teacher could close the page now.' },
];
const FINISH: readonly HarnessStep[] = [
  { node: 'validate', says: 'The lesson matches the schema, and the models are the teacher’s own.' },
  { node: 'save', says: 'Saved to My lessons.' },
];

export const HARNESS_STORIES: readonly HarnessStory[] = [
  {
    id: 'lesson', name: 'Make a new lesson', message: 'Teach the human heart to Grade 9, 45 minutes',
    steps: [
      { node: 'prompt', says: 'The teacher types one line on Home.' },
      { node: 'router', says: 'It names a topic and a class, so rules know it is a lesson. No AI is asked.' },
      { node: 'focus', says: 'Leo suggests objectives such as “Trace the path of blood through the four chambers”.', ai: true },
      { node: 'goals', says: 'Four goals go into the brief. The class was in the request, so nothing is asked.' },
      { node: 'modelplan', says: 'Leo decides a human heart model is the one to look for.', ai: true },
      { node: 'models', says: 'Your turn: choose your 3D models.' },
      { node: 'outline', says: 'Leo plans 45 minutes: opener, explore the heart, teach it back, exit quiz.', ai: true },
      { node: 'approve', says: 'Your turn: check the timings and press Build the lesson.' },
      ...BUILD,
      { node: 'web', says: '“Human heart” is searched on the web. Only those words leave the platform.' },
      { node: 'webpages', says: 'Two pages fit. They are read, and listed under the lesson’s sources.' },
      { node: 'write', says: 'Four parts are written at the same time, with facts from those pages.', ai: true },
      { node: 'check', says: 'Leo answers its own quiz again. A question with two different answers is dropped.', ai: true },
      { node: 'slides', says: 'Each section becomes slides, and unproven facts are removed.', ai: true },
      ...FINISH,
      { node: 'ready', says: 'The lesson is ready to open.' },
    ],
  },
  {
    id: 'textbook', name: 'Use the textbooks', message: 'Teach irrigation methods to Class 10 Agriculture (CBSE), 40 minutes',
    steps: [
      { node: 'prompt', says: 'The teacher names the class, the subject and the board.' },
      { node: 'router', says: 'Rules know it is a lesson, and keep the board: CBSE.' },
      { node: 'focus', says: 'Leo suggests objectives.', ai: true },
      { node: 'goals', says: 'The goals and the board go into the brief.' },
      { node: 'modelplan', says: 'Leo looks for a model that shows irrigation.', ai: true },
      { node: 'models', says: 'Your turn: choose your 3D models.' },
      { node: 'outline', says: 'Leo reads passages from the CBSE Class 10 Agriculture book, then plans the lesson.', ai: true, books: 'found' },
      { node: 'approve', says: 'Your turn: check the timings and press Build the lesson.' },
      ...BUILD,
      { node: 'write', says: 'The text, objectives, quiz and teach-back task are written from the same book.', ai: true, books: 'found' },
      { node: 'check', says: 'The quiz is answered again without the books, so a wrong key still shows.', ai: true },
      { node: 'slides', says: 'Slides are made from the text already written. The books are not searched again.', ai: true },
      ...FINISH,
      { node: 'ready', says: 'A lesson that follows the class’s own book.' },
    ],
  },
  {
    id: 'nobook', name: 'No book fits', message: 'Teach photosynthesis to Class 8, IGCSE, 40 minutes',
    steps: [
      { node: 'approve', says: 'The outline is approved. The library has no IGCSE books.' },
      ...BUILD,
      { node: 'write', says: 'The search finds nothing. Books of another board would mislead, so Leo writes from general knowledge.', ai: true, books: 'none' },
      { node: 'check', says: 'The quiz is checked as usual.', ai: true },
      { node: 'slides', says: 'The slides are designed.', ai: true },
      ...FINISH,
      { node: 'ready', says: 'The lesson is ready, without textbook facts behind it.' },
    ],
  },
  {
    id: 'simulation', name: 'Build a simulation', message: 'Build a simulation of a pendulum with a length slider',
    steps: [
      { node: 'prompt', says: 'The teacher asks for a simulation, not a lesson.' },
      { node: 'router', says: 'Rules recognise it. No AI is asked.' },
      { node: 'elsewhere', says: 'The Scene Builder opens and Leo starts building the 3D scene there.', ai: true },
    ],
  },
  {
    id: 'hello', name: 'Just talk', message: 'What’s a good way to introduce fractions?',
    steps: [
      { node: 'prompt', says: 'The teacher asks a question, not for a lesson.' },
      { node: 'router', says: 'Leo reads it as conversation and writes a short answer.', ai: true },
      { node: 'chat', says: 'The answer appears in the chat, with a button to plan a lesson on fractions.' },
    ],
  },
  {
    id: 'news', name: 'Ask about something recent', message: 'What are the latest findings about water on the Moon?',
    steps: [
      { node: 'prompt', says: 'The teacher asks about something that changes.' },
      { node: 'router', says: '“Latest” tells the rules that Leo’s own knowledge may be out of date.' },
      { node: 'web', says: 'The question is searched on the web.' },
      { node: 'webpages', says: 'The best pages are found.' },
      { node: 'router', says: 'Leo answers from those pages, or says it couldn’t find out.', ai: true },
      { node: 'chat', says: 'The answer appears with links to the pages it came from.' },
    ],
  },
  {
    id: 'question', name: 'Ask while planning', message: 'Is five minutes enough for the quiz?',
    steps: [
      { node: 'approve', says: 'The outline is on screen, and the teacher has a doubt.' },
      { node: 'turn', says: 'Leo sees a question, not an instruction, and answers from the outline.', ai: true },
      { node: 'approve', says: 'The outline is unchanged. It is still the teacher’s turn.' },
    ],
  },
  {
    id: 'change', name: 'Change the outline', message: 'Make the opener shorter and give the quiz ten minutes',
    steps: [
      { node: 'approve', says: 'The teacher wants a different plan.' },
      { node: 'turn', says: 'Leo reads a change.', ai: true },
      { node: 'outline', says: 'The outline is planned again with that request.', ai: true },
      { node: 'approve', says: 'Your turn: check the new timings.' },
    ],
  },
  {
    id: 'revise', name: 'Change a finished lesson', message: 'Add an everyday example to the first section',
    steps: [
      { node: 'ready', says: 'The lesson is finished, and the conversation is still open.' },
      { node: 'turn', says: 'Leo reads a change. A question would have been answered here, with no rebuild.', ai: true },
      ...BUILD,
      { node: 'write', says: 'The lesson is written again with the change, keeping its sections and models.', ai: true },
      { node: 'check', says: 'The new quiz is checked.', ai: true },
      { node: 'slides', says: 'The slides are designed again.', ai: true },
      ...FINISH,
      { node: 'ready', says: 'The same lesson, updated.' },
    ],
  },
  {
    id: 'offline', name: 'AI worker is offline', message: 'Volcanoes for Class 8, 40 minutes',
    steps: [
      { node: 'prompt', says: 'The teacher asks as usual. No worker is running.' },
      { node: 'router', says: 'Rules see a topic and a class, so it is a lesson.' },
      { node: 'focus', says: 'After 25 seconds, objectives come from fixed sentences.', ai: 'lost' },
      { node: 'goals', says: 'Plainer goals go into the brief.' },
      { node: 'modelplan', says: 'The topic itself is searched: volcanoes.', ai: 'lost' },
      { node: 'models', says: 'Your turn: choose your 3D models.' },
      { node: 'outline', says: 'A rule-based outline is used.', ai: 'lost' },
      { node: 'approve', says: 'Your turn: approve the outline.' },
      ...BUILD,
      { node: 'write', says: 'Every part fails twice, so the outline’s own wording is kept.', ai: 'lost' },
      { node: 'check', says: 'There are no questions to check. A self-check takes the quiz’s place.' },
      { node: 'slides', says: 'Template slides are kept.', ai: 'lost' },
      ...FINISH,
      { node: 'ready', says: 'A thin lesson is saved and still shown as ready. This is a weak spot to fix.' },
    ],
  },
];

/** The board's node for each step the agent runner reports on a real task. */
export const PROGRESS_NODES: Readonly<Record<string, string>> = {
  sources: 'claim', web: 'webpages', outline: 'claim', write: 'write', check: 'check', slides: 'slides', pictures: 'slides', save: 'save', proposal: 'save',
};
