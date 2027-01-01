import { EXPLORER_COURSES, modelTypes } from './explorer-courses';

/**
 * Learner-facing Academy handbook.
 *
 * Level 1 is named Explorer in the Teacher Academy course drafts.
 * Level 2 and Level 3 names are still pending. Do not invent those titles.
 * Keep slugs stable so module links and bookmarks continue to work.
 *
 * Every article uses the same shape where it fits:
 * What this is → Who this is for → Do this → Check this → If something fails.
 */

export type DocBlock =
  | { type: 'p'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'list'; items: string[] }
  | { type: 'note'; text: string }
  | { type: 'image'; src: string; alt: string; caption: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'sources'; items: { cite: string; title: string; url: string; finding: string }[] };

export type AcademyDoc = {
  slug: string;
  title: string;
  summary: string;
  group:
    | 'Start here'
    | 'Learning path'
    | 'Teacher courses'
    | 'Create and teach'
    | 'Models and sources'
    | 'Reference';
  audience: string;
  related: string[];
  practicePath?: string;
  practiceLabel?: string;
  sections: { heading: string; blocks: DocBlock[] }[];
};

const p = (text: string): DocBlock => ({ type: 'p', text });
const steps = (...items: string[]): DocBlock => ({ type: 'steps', items });
const list = (...items: string[]): DocBlock => ({ type: 'list', items });
const note = (text: string): DocBlock => ({ type: 'note', text });
const image = (src: string, alt: string, caption: string): DocBlock => ({
  type: 'image',
  src,
  alt,
  caption,
});
const table = (headers: string[], rows: string[][]): DocBlock => ({
  type: 'table',
  headers,
  rows,
});
/** Research with a link to the paper (its DOI), and what it found in plain words. */
const sources = (
  ...items: { cite: string; title: string; url: string; finding: string }[]
): DocBlock => ({ type: 'sources', items });

const HANDBOOK_DOCS: AcademyDoc[] = [
  {
    slug: 'overview',
    title: 'What Academy is',
    summary: 'Academy is the guide. LessonCloud is where you make, teach, and study lessons.',
    group: 'Start here',
    audience: 'Teachers, learners, and anyone new to LessonCloud',
    related: ['getting-started', 'learning-paths', 'study-a-lesson', 'academy-site'],
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'LessonCloud Teacher Academy is the public guide at academy.lessoncloud.app. Read here. Practise in LessonCloud.',
          ),
          p(
            'LessonCloud is the signed-in app. That is where you create a lesson, open a 3D model, present to a class, or study a shared lesson.',
          ),
          p(
            'Academy is for school teachers and for college and university lecturers. The steps are the same at every level: describe your class, and LessonCloud pitches the lesson to it, from Class 1 to final-year undergraduates and postgraduates.',
          ),
        ],
      },
      {
        heading: 'Choose your path',
        blocks: [
          table(
            ['If you are', 'Start here', 'Then'],
            [
              ['A teacher, and 3D is new', 'Getting started, then Level 1 Explorer', 'Course 1.1, then 1.2, then 1.3'],
              ['A teacher who already makes lessons', 'Level 2 or Level 3', 'The matching skill articles'],
              ['A college or university lecturer', 'Getting started, then Level 2', 'Name the course and year in your prompt, such as "2nd year B.Sc" or "Semester 3 B.Tech"'],
              ['A learner with a link or lesson code', 'Study a lesson, then Share and join', 'My progress after you save work'],
            ],
          ),
        ],
      },
      {
        heading: 'How to read an article',
        blocks: [
          steps(
            'Read What this is, so you know the job of the page.',
            'Follow Do this in LessonCloud.',
            'Use Check this before you move on.',
            'If something fails, open Troubleshooting.',
          ),
        ],
      },
      {
        heading: 'What Academy does not do',
        blocks: [
          list(
            'It does not create, edit, present, or study a lesson.',
            'It does not sign you in to LessonCloud.',
            'Only the registered two-day workshop awards an Academy certificate. Self-study articles do not.',
            'It does not save your progress yet.',
          ),
          note(
            'Level 1 is named Explorer in the course drafts. Level 2 and Level 3 names are still pending. None of these labels is a live credential.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can say which site is Academy and which site is LessonCloud.',
            'You know which of the three paths above is yours.',
            'You know that practice happens in LessonCloud.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'Pick your path, sign in if you need to, and finish one small first task.',
    group: 'Start here',
    audience: 'New visitors',
    related: ['overview', 'accounts', 'study-a-lesson', 'level-1', 'create-a-lesson'],
    practicePath: '/learn/signup',
    practiceLabel: 'Create a LessonCloud account',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'This page is the first hour. Teachers make one short private lesson. Learners open a shared lesson and study it. Academy stays the place to read. LessonCloud stays the place to practise.',
          ),
        ],
      },
      {
        heading: 'What you need',
        blocks: [
          list(
            'A modern browser.',
            'Academy can be read without an account.',
            'LessonCloud needs an account for practice, creating, and saving study progress.',
            'Teachers: one topic you know, such as the human heart, photosynthesis, or a gear train.',
            'Learners: the teacher’s link or lesson code.',
          ),
        ],
      },
      {
        heading: 'If you are a teacher',
        blocks: [
          steps(
            'Create or sign in to a LessonCloud account.',
            'Open Home. You should see “What shall we teach today?”',
            'If 3D teaching is new, read Course 1.1 before you plan a class.',
            'Make one short private lesson. A first Explorer prompt can be: “Class 10, human heart, 10 minutes, one question: why is the left wall thicker?”',
            'Open the saved draft. Read every section. Correct anything that is wrong.',
            'Study the lesson once as a learner would.',
          ),
        ],
      },
      {
        heading: 'If you are a learner',
        blocks: [
          steps(
            'Open the teacher’s link, Discover, or Join with a lesson code.',
            'Sign in or create an account if LessonCloud asks.',
            'Start at the first section. Read, look at the model, then answer.',
            'Use Save & continue so your place is kept.',
            'Open My progress if you want to see what you finished.',
          ),
        ],
      },
      {
        heading: 'Pick a starting level',
        blocks: [
          list(
            'Level 1 Explorer if 3D teaching is new, or if you have never made a LessonCloud lesson.',
            'Level 2 if you can already open a lesson and now need models, labels, presenting, and sharing.',
            'Level 3 if you already teach with LessonCloud and need sources, languages, review, and progress.',
          ),
          note('Learners do not need a level. Use Study a lesson and Share and join.'),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can say how Academy and LessonCloud differ.',
            'Teachers: you have one private draft that you have opened.',
            'Learners: you can open the shared lesson and move to the next section.',
            'You know which article to read next.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          p('Open Troubleshooting. Start with I cannot sign in, or Study or share is blocked.'),
        ],
      },
    ],
  },
  {
    slug: 'accounts',
    title: 'Accounts and signing in',
    summary: 'How to sign in, what teachers and learners see, and what stays private.',
    group: 'Start here',
    audience: 'Anyone who will practise, teach, or study in LessonCloud',
    related: ['getting-started', 'share-and-join', 'troubleshooting'],
    practicePath: '/login',
    practiceLabel: 'Sign in to LessonCloud',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Academy is public. LessonCloud is the signed-in workspace. Lessons, models, sources, and study progress belong to that workspace.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open LessonCloud, not Academy, and choose sign up or sign in.',
            'Use email and password, or Google if that option is offered.',
            'If Google sign-in is new, finish the workspace setup the site asks for.',
            'After sign-in, LessonCloud opens Home at /workspace.',
          ),
        ],
      },
      {
        heading: 'What teachers and learners see',
        blocks: [
          image(
            '/docs/home.png',
            'LessonCloud Home with the lesson prompt, Lesson, 3D Model Lab, and Scene Builder cards',
            'Home is the starting point. Type a topic and class, or choose Lesson, 3D Model Lab, or Scene Builder.',
          ),
          table(
            ['Place', 'Teachers see', 'Learners see'],
            [
              ['Home', '“What shall we teach today?”', 'The same Home prompt'],
              ['Lessons list', 'Teaching materials', 'My lessons'],
              ['3D Studio', '3D Model Lab, Scene Builder, Experience Gallery', 'The same studio tools, plus My progress'],
              ['Other sidebar items', 'Library, My sources, Discover lessons, Slide templates', 'The same items'],
            ],
          ),
          list(
            'Library holds private 3D models.',
            'My sources holds PDFs, slides, notes, links, and images.',
            'Discover lessons lists public lessons.',
            'Slide templates shows the eight classroom layouts.',
            'Docs in the workspace are short guides. Academy is the longer handbook.',
          ),
        ],
      },
      {
        heading: 'Privacy',
        blocks: [
          list(
            'A new draft starts private.',
            'Uploaded models and source files start private.',
            'Sharing is a separate decision. Review the lesson first.',
            'A learner opens a shared lesson with a link or a lesson code.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You signed in on LessonCloud, not on Academy.',
            'You can find Home and your lessons list.',
            'You know that a new draft is private until you share it.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          p('Open Troubleshooting, then I cannot sign in.'),
        ],
      },
    ],
  },
  {
    slug: 'academy-site',
    title: 'How this site is organised',
    summary: 'The Academy pages, the handbook groups, and the order to use them.',
    group: 'Start here',
    audience: 'Everyone',
    related: ['overview', 'learning-paths', 'troubleshooting'],
    sections: [
      {
        heading: 'Pages',
        blocks: [
          table(
            ['Page', 'Use it to'],
            [
              ['Home', 'Choose a path, see the three levels, and open LessonCloud'],
              ['Learning path', 'See every level and its modules in order'],
              ['A level page', 'Work through that level from top to bottom'],
              ['Docs', 'Open any handbook article or teacher course'],
              ['An article', 'Read one skill, then practise in LessonCloud'],
            ],
          ),
          image(
            '/docs/workspace-docs.png',
            'In-app LessonCloud Docs with short guides',
            'LessonCloud Docs at /workspace/docs are short in-app guides. This Academy handbook is the longer version.',
          ),
        ],
      },
      {
        heading: 'Handbook groups',
        blocks: [
          list(
            'Start here: what Academy is, accounts, and how the site works.',
            'Learning path: levels and the Explorer guide.',
            'Teacher courses: Course 1.1, 1.2, and 1.3.',
            'Create and teach: lessons, study, present, share, language, review, progress.',
            'Models and sources: 3D Model Lab, labels, Scene Builder, My sources.',
            'Reference: glossary, troubleshooting, and how editors update level names.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Read What Academy is, then Getting started.',
            'Open Learning path and pick a level, or open Study a lesson if you are a learner.',
            'If you start at Level 1, read Course 1.1, then 1.2, then 1.3.',
            'Complete that level’s modules from top to bottom.',
            'Practise in LessonCloud before the next module.',
          ),
        ],
      },
      {
        heading: 'If a page is missing',
        blocks: [
          p(
            'An unknown level or article shows Page not found. Use Learning path or Docs to return. The current level ids are level-1, level-2, and level-3. Course ids are course-1-1, course-1-2, and course-1-3.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can open Home, Learning path, and Docs.',
            'You know which handbook group holds the article you need.',
            'Learners: you can open Study a lesson without picking a teacher level.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'learning-paths',
    title: 'How the learning path works',
    summary: 'One path, three starting levels, modules, articles, and practice.',
    group: 'Learning path',
    audience: 'Teachers and anyone following a level',
    related: ['certification-levels', 'level-1', 'level-2', 'level-3', 'study-a-lesson'],
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Academy has one learning path. Levels let you start at the point that matches your experience. Everyone still uses the same LessonCloud product.',
          ),
          p(
            'A level is a chapter. A module is one skill or one teacher course. Each module opens one article.',
          ),
          p(
            'Level 1 Explorer is built around three teacher courses. Level 2 and Level 3 are product skills until those later course drafts exist.',
          ),
        ],
      },
      {
        heading: 'Do this for each module',
        blocks: [
          steps(
            'Read the module title and summary on the level page.',
            'Open the article and read every section.',
            'Follow Do this in LessonCloud.',
            'Use Check this before you continue.',
            'If something fails, open Troubleshooting before you skip ahead.',
          ),
        ],
      },
      {
        heading: 'Why practice is in LessonCloud',
        blocks: [
          p(
            'Academy does not host the lesson editor, 3D Model Lab, Scene Builder, or the study player. Those tools need a signed-in workspace and private files.',
          ),
        ],
      },
      {
        heading: 'What will change later',
        blocks: [
          p(
            'Level 1 already uses the draft name Explorer. When Level 2 and Level 3 names are confirmed, those labels may change. The skill articles will stay.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You know which level you are on.',
            'You know that a module is not finished until you have practised it.',
            'Learners: you can skip the teacher levels and open Study a lesson.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'certification-levels',
    title: 'Certification levels',
    summary: 'Level 1 Explorer, the pending later names, and what a level means today.',
    group: 'Learning path',
    audience: 'Teachers, learners, and editors',
    related: ['learning-paths', 'level-1', 'course-1-1', 'level-2', 'level-3', 'update-levels'],
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A level is a chapter of the learning path. It is a place to start and a set of articles. It is not an exam result, a badge, or a licence.',
          ),
          note(
            'The course drafts name Level 1 as Explorer. Only the registered two-day workshop awards an Academy certificate. Self-study articles do not. The draft certificate line is: “This is a LessonCloud certificate. It is not a government qualification.”',
          ),
        ],
      },
      {
        heading: 'The current ladder',
        blocks: [
          table(
            ['Level', 'Name now', 'Who it is for', 'What you do'],
            [
              ['Level 1', 'Explorer', 'Teachers new to 3D, and anyone new to LessonCloud', 'Courses 1.1, 1.2 and 1.3, then a first lesson'],
              ['Level 2', 'Name pending', 'People who can already open a lesson', 'Models, labels, scenes, presenting, and sharing'],
              ['Level 3', 'Name pending', 'People who already teach with LessonCloud', 'Sources, languages, review, progress, and Discover'],
            ],
          ),
        ],
      },
      {
        heading: 'Draft course rules for Level 1',
        blocks: [
          list(
            'Each Explorer course is two hours: five units, then practice and a quiz.',
            'The draft pass mark is 7 out of 10.',
            'Course 1.1 practice is recommended and not marked.',
            'Take 1.1 first if 3D is new, then 1.2, then 1.3.',
          ),
          p(
            'This self-study course does not mix quiz order, mark answers, or print a certificate number. Use the quiz in each course article to check yourself.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can name the three levels and who each one is for.',
            'You know that Explorer is a draft Level 1 name.',
            'You know that finishing an article is not a certificate.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'level-1',
    title: 'Level 1 Explorer guide',
    summary: 'For teachers new to 3D: three courses, a first lesson, and a first study session.',
    group: 'Learning path',
    audience: 'People new to LessonCloud or to 3D teaching',
    related: ['getting-started', 'course-1-1', 'course-1-2', 'course-1-3', 'create-a-lesson', 'level-2'],
    practicePath: '/workspace',
    practiceLabel: 'Open LessonCloud Home',
    sections: [
      {
        heading: 'Who should start here',
        blocks: [
          p(
            'Start at Level 1 Explorer if 3D teaching is new to you, if you have not yet created a LessonCloud lesson, or if you are not sure how Academy and the workspace differ.',
          ),
          p(
            'Each Explorer course is two hours. The aim is classroom skill. After the courses, you still make and study a real lesson in the app.',
          ),
        ],
      },
      {
        heading: 'The three courses',
        blocks: [
          table(
            ['Course', 'You leave able to', 'Running example'],
            [
              ['1.1 Your first 3D lesson', 'Plan and run a 10-minute 3D moment on one screen', 'The human heart'],
              ['1.2 Questions that get students talking', 'Start and keep real student talk around a model', 'Phases of the Moon'],
              ['1.3 Hold attention without distraction', 'Open with a useful hook, guide the eyes, and cut extras', 'Why volcanoes explode'],
            ],
          ),
        ],
      },
      {
        heading: 'Modules in order',
        blocks: [
          steps(
            'Know the two sites. Read What Academy is.',
            'Create or sign in to an account.',
            'Read Course 1.1 and make a 10-minute lesson.',
            'Read Course 1.2 and plan three thinking questions.',
            'Read Course 1.3 and clean up one lesson.',
            'Make a first LessonCloud lesson. Also read The lesson planner.',
            'Study that lesson.',
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Sign in and open Home.',
            'Create one lesson for a real topic you will teach in the next two weeks.',
            'Use the three-question test, the five-point model check, and the five teaching steps.',
            'Open the saved draft and read every section.',
            'Study the lesson from the first section to the last.',
            'Write down one fact you would correct, and one extra you would remove.',
          ),
        ],
      },
      {
        heading: 'Ready for Level 2 when',
        blocks: [
          list(
            'You can say when 3D helps and when a picture is enough.',
            'You can sign in and find Home, Teaching materials, and Library.',
            'You have one private draft that you created yourself.',
            'You can study that draft without getting lost between sections.',
            'You can present ten minutes with one question, two stops, and a check without the model.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You have read Course 1.1, then 1.2, then 1.3, or you know why you skipped ahead.',
            'You have one private draft that you studied from the first section to the last.',
            'You can say when 3D helps and when a picture is enough.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'level-2',
    title: 'Level 2 guide',
    summary: 'Models, labels, scenes, presenting, and sharing a lesson.',
    group: 'Learning path',
    audience: 'People who can already open a lesson',
    related: ['model-lab', 'labels-and-studio', 'present-a-lesson', 'share-and-join', 'course-1-1', 'level-3'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Open 3D Model Lab',
    sections: [
      {
        heading: 'Who should start here',
        blocks: [
          p(
            'Start at Level 2 if you already have a LessonCloud draft and can study it. This level makes the lesson visual and usable by other people.',
          ),
          p(
            'If you skipped Level 1, still read Course 1.1 before you present. The 10-minute plan and the five-point model check belong in every class, not only in the first course.',
          ),
        ],
      },
      {
        heading: 'Modules in order',
        blocks: [
          table(
            ['Module', 'You practise', 'Article'],
            [
              ['Prepare a 3D model', 'Open, check, and move around a model', '3D Model Lab and Library'],
              ['Label the model', 'Place pins and review AI labels', 'Labels and the annotation studio'],
              ['Build or reuse a scene', 'Use Scene Builder when one model is not enough', 'Scene Builder'],
              ['Present the lesson', 'Lead a class on one screen', 'Present a lesson'],
              ['Share and join', 'Publish a reviewed lesson and open it as a learner', 'Share and join a lesson'],
            ],
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Open or upload one model you have the right to use. Run the five-point check.',
            'Add at least three labels on real parts. Move a pin if it sits in the wrong place.',
            'Keep only the labels you will open in class.',
            'Present two sections, including one question. Wait three seconds. Do not reveal the answer too early.',
            'Share the lesson, then open it from a learner’s point of view.',
          ),
        ],
      },
      {
        heading: 'Ready for Level 3 when',
        blocks: [
          list(
            'You can open a model, move the camera, and read its labels.',
            'You can present a lesson without using the editor.',
            'You can say who can currently see the lesson.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can open a model and place at least three labels on real parts.',
            'You can present two sections without using the editor.',
            'You shared a reviewed lesson and opened it as a learner would.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'level-3',
    title: 'Level 3 guide',
    summary: 'Your own sources, class language, review, progress, and Discover.',
    group: 'Learning path',
    audience: 'People who already teach with LessonCloud',
    related: ['sources-and-folders', 'languages', 'review-before-teaching', 'progress-and-discover'],
    practicePath: '/workspace/sources',
    practiceLabel: 'Open My sources',
    sections: [
      {
        heading: 'Who should start here',
        blocks: [
          p(
            'Start at Level 3 if you already create, present, and share lessons. This level is about your own material, quality checks, and what learners did.',
          ),
        ],
      },
      {
        heading: 'Modules in order',
        blocks: [
          table(
            ['Module', 'You practise', 'Article'],
            [
              ['Use your own material', 'Upload sources and keep folders clear', 'Sources and folders'],
              ['Teach in the class language', 'Request a supported language and review the draft', 'Teach in another language'],
              ['Review before teaching', 'Check facts, answers, labels, credits, and sharing', 'Review before teaching'],
              ['Read progress and Discover', 'See saved study, and keep private drafts private', 'Progress and Discover'],
            ],
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Upload one PDF, slide deck, or note that you are allowed to use.',
            'Create or revise a lesson so it follows that source.',
            'If the class needs another language, write the request in that language and review every section.',
            'Review every quiz answer and every image or model credit.',
            'Teach or study the lesson. Learners then open My progress. Teachers use Teaching materials, because /workspace/progress shows Teaching workspace for teacher accounts.',
            'Open Discover and confirm that a private draft does not appear there.',
          ),
        ],
      },
      {
        heading: 'You have finished the current path when',
        blocks: [
          list(
            'A lesson can follow your own source material.',
            'You can teach in a supported language when the class needs it.',
            'You review before sharing, every time.',
            'You can tell Progress, Discover, and private drafts apart.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'A lesson follows one source you uploaded.',
            'You reviewed facts, answers, visuals, and sharing rights before publishing.',
            'A private draft does not appear in Discover.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'create-a-lesson',
    title: 'Create a lesson',
    summary: 'Write a clear request, confirm the planner, and open the saved draft.',
    group: 'Create and teach',
    audience: 'Teachers and anyone making a first lesson',
    related: ['lesson-planner', 'edit-a-draft', 'course-1-1', 'level-1'],
    practicePath: '/workspace',
    practiceLabel: 'Start a lesson on Home',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A lesson is a private draft made of timed sections. A section can hold an explanation, a 3D model, labels, an image, a question, and teaching notes. Review the draft before anyone else studies it or sees it presented.',
          ),
        ],
      },
      {
        heading: 'Write a useful request',
        blocks: [
          p(
            'On Home, name the topic, the class, and the time. For a first Explorer lesson, ask for ten minutes and one question. Example: “Class 10, human heart, 10 minutes, one question: why is the left wall thicker?” A longer request still works, such as “Teach photosynthesis to Class 7 in 40 minutes”. You can write in a supported language. Home also offers Quickstarts such as Photosynthesis, The human heart, and Gear trains.',
          ),
          image(
            '/docs/home.png',
            'Home prompt that starts a lesson from a topic and class',
            'Home asks “What shall we teach today?” Press Enter to send the request, or choose Create a lesson.',
          ),
          list(
            'Name the topic.',
            'Name the class or grade if you have one.',
            'Name the length. For a first 3D moment, ask for 10 minutes inside a normal lesson.',
            'Name the one question the class should be able to answer.',
            'Say slides or document if you already know the format.',
            'Attach a model or source later in the planner if the lesson must follow your material.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Sign in and open Home.',
            'Type the request, or choose a Quickstart if one matches the topic.',
            'Send the request. LessonCloud opens the planner.',
            'Confirm prompt, format, audience, models, and the timed outline.',
            'Let LessonCloud write the lesson. The draft saves to Teaching materials or My lessons.',
            'Open the draft. Do not teach from an unread draft.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The draft title matches the topic you asked for.',
            'The sections fit the time you asked for, or you know why they do not.',
            'You can open the draft again after a refresh.',
            'The draft is still private.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          p('Open Troubleshooting, then The lesson was not created.'),
        ],
      },
    ],
  },
  {
    slug: 'lesson-planner',
    title: 'The lesson planner',
    summary: 'Confirm format, class, models, outline, and presentation flow before the lesson is written.',
    group: 'Create and teach',
    audience: 'People creating a lesson',
    related: ['create-a-lesson', 'edit-a-draft', 'present-a-lesson', 'course-1-1'],
    practicePath: '/workspace',
    practiceLabel: 'Open the planner from Home',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'The planner is the review step between a short request and a written lesson. The left rail lists six steps: Prompt, Format, Audience, 3D models, Timed outline, and Interactive lesson. You can also start from a blank lesson.',
          ),
          image(
            '/docs/planner.png',
            'Lesson planner step 1 asking what to teach today',
            'Step 1 of 6 asks for the lesson prompt. Include the class or year to skip the audience step.',
          ),
        ],
      },
      {
        heading: 'The six steps',
        blocks: [
          table(
            ['Step', 'What you decide'],
            [
              ['Prompt', 'The topic. Include the class or year when you know it.'],
              ['Format', 'Presentation by default. Slides suit presenting. A document suits reading and study.'],
              ['Audience', 'The grade or group and the length. The planner starts at 40 minutes. A first 3D moment can be 10 minutes.'],
              ['3D models', 'Pick a model, or continue with none if the topic does not need one. Use the three-question test from Course 1.1.'],
              ['Timed outline', 'Read the timed sections and adjust them before the lesson is written.'],
              ['Interactive lesson', 'LessonCloud writes slides or a document with 3D.'],
            ],
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Read every outline title in order.',
            'Check that the first section asks a question before the model is shown.',
            'Check that students predict before they explore.',
            'Keep two stopping places in the explore step, not a tour of every part.',
            'Check that a final question can be answered without the model.',
            'Remove or rewrite a section that does not serve the class.',
            'Confirm the outline only when you would teach from it after a later fact check.',
          ),
        ],
      },
      {
        heading: 'Presentation flows',
        blocks: [
          table(
            ['Flow', 'Use it when'],
            [
              ['Freeform', 'You want the regular lesson outline'],
              ['Mystery', 'You want a prediction before the explanation'],
              ['Story', 'You want evidence inside a decision'],
              ['Visual model', 'You want to build a system in stages'],
              ['Claim', 'You want students to reconsider as evidence arrives'],
            ],
          ),
          p('Choose the flow that matches the lesson. You can still edit the draft afterwards.'),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The outline asks before it tells.',
            'A model is present only if 3D helps this topic.',
            'You can explain why each section is there.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'edit-a-draft',
    title: 'Edit a draft',
    summary: 'Open a saved lesson, correct it, and keep it private while you edit.',
    group: 'Create and teach',
    audience: 'Anyone who owns a draft',
    related: ['create-a-lesson', 'review-before-teaching', 'study-a-lesson', 'course-1-3'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open Teaching materials',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'The editor shows the section outline and the current section. Change learner-facing text, questions, visuals, labels, and teaching notes. The draft stays private while you edit. Teachers open drafts from Teaching materials. Learners open their own work from My lessons.',
          ),
          image(
            '/docs/lessons.png',
            'Teaching materials page with folders, filters, and Create lesson',
            'Teaching materials holds drafts and published lessons. Filter All lessons, Drafts, Published, or Shared with me.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open Teaching materials or My lessons.',
            'Find the draft by title, search, folder, or the Drafts filter.',
            'Change one section at a time.',
            'Read the learner-facing text aloud. If it sounds like a teacher instruction, rewrite it for the learner.',
            'Keep answer keys out of the learner explanation until the question has been asked.',
            'If a model is missing, check the section visual before you rewrite the whole lesson.',
            'Remove extras that do not help the main idea: unused labels, constant spinning, or decoration.',
            'Save, then study the same section to see what a learner will see.',
          ),
        ],
      },
      {
        heading: 'What you can edit',
        blocks: [
          list(
            'Section titles and learner-facing explanations.',
            'Questions, options, and the explanation after an answer.',
            'The visual: a model, an image, or no visual.',
            'Labels attached to a model section.',
            'Teaching notes. If you share your screen, notes on that screen can be seen.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'Every section has a clear purpose.',
            'Questions match the explanation that came before them.',
            'The first question can be asked before the model is shown.',
            'The draft is still private.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'study-a-lesson',
    title: 'Study a lesson',
    summary: 'For learners and teachers: move through sections, models, and questions, and save progress.',
    group: 'Create and teach',
    audience: 'Learners, and teachers checking a draft',
    related: ['share-and-join', 'progress-and-discover', 'getting-started'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to study',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Study is the learner path. You read a section, inspect the visual, answer a question if there is one, and continue. Present is the classroom path, led by the teacher.',
          ),
          p(
            'Teachers should study every draft once before class. That is the fastest way to see a missing model, a wrong label, or a question that gives the answer away.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open the lesson from My lessons, Teaching materials, a share, Discover, or a lesson code.',
            'Start at the first section. Read the explanation before you touch the model.',
            'If there is a 3D model, orbit it and open each labelled pin.',
            'Answer the question and read the feedback.',
            'Use Previous if you need to reread. Use Save & continue to keep progress.',
            'Finish a quiz or practice section before you continue.',
            'Finish the last section and read any recap.',
          ),
        ],
      },
      {
        heading: 'If something is blocked',
        blocks: [
          list(
            'A generated section can show review required until the teacher confirms it.',
            'A quiz or practice section stays closed until the activity is completed.',
            'If a model does not load, wait for the 3D view, then reset the camera.',
            'If a label or visual is wrong, tell the teacher, or return to the draft if you own it.',
            'If the lesson will not open, check the link or lesson code with the teacher.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can move from section to section without losing your place.',
            'A wrong answer does not pretend to be a correct one.',
            'Reloading the lesson keeps completed sections when progress was saved.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'present-a-lesson',
    title: 'Present a lesson',
    summary: 'Lead a class on one screen: ask first, show the model, wait, and check without the model.',
    group: 'Create and teach',
    audience: 'Teachers',
    related: ['course-1-1', 'course-1-2', 'edit-a-draft', 'review-before-teaching'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to present',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Present puts the visual on a large stage and keeps the explanation beside it. Use it when you are teaching a room with one screen. If you share your display, presenter notes on that screen can be seen. Slide templates on /workspace/templates show the eight classroom layouts that slide lessons use automatically.',
          ),
          image(
            '/docs/templates.png',
            'Presentation templates gallery with Look closely selected',
            'Slide templates: Look closely, Predict first, Side by side, Take a side, Teach back, Find the rule, Zoom in, and Read the evidence.',
          ),
        ],
      },
      {
        heading: 'Before class',
        blocks: [
          steps(
            'Open the reviewed lesson once on the classroom screen.',
            'Stand at the back row and check that the key part is clear.',
            'Keep two screenshots ready in case the internet or the power fails.',
            'Decide your two stopping places and practise reaching them.',
          ),
        ],
      },
      {
        heading: 'Do this in class',
        blocks: [
          steps(
            'Open the reviewed lesson and choose Present.',
            'Ask the question first. Keep the model hidden until students have predicted.',
            'Show the model. Turn it slowly. Stop at two places only.',
            'Wait at least three seconds after a question. Keep the model still while students think.',
            'Ask pairs to agree on one sentence, then hear two pairs.',
            'Hide the model and ask one new question.',
            'Open Discuss this section when you want a prompt without leaving the stage.',
            'Leave Present when the lesson is finished.',
          ),
        ],
      },
      {
        heading: 'Classroom habits',
        blocks: [
          list(
            'Say where to look, pause, then explain. Open one hotspot at a time.',
            'Ask the class to inspect a named part before you reveal the label.',
            'After an answer, ask “What makes you think so?” or “Where can you see that on the model?”',
            'Spoken answers and paper responses still count. The screen does not have to collect every answer.',
            'End with: “What is this model hiding from us?”',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The class predicted before they saw the model.',
            'You stopped at two places, not at every part.',
            'You asked one check question after the model was hidden.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'share-and-join',
    title: 'Share and join a lesson',
    summary: 'Teachers publish a reviewed lesson. Learners open it with a link or a lesson code.',
    group: 'Create and teach',
    audience: 'Teachers and learners',
    related: ['review-before-teaching', 'study-a-lesson', 'accounts'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to share',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A draft stays private until you review and publish it. Publication creates a release. Later edits stay in a new draft until you publish again. Learners see the release, not the unfinished draft.',
          ),
        ],
      },
      {
        heading: 'Do this as a teacher',
        blocks: [
          steps(
            'Open the lesson from Teaching materials or My lessons.',
            'Choose Review & share.',
            'Tick each statement only after you have checked it: I reviewed the facts and explanations. I checked every quiz answer and explanation. I previewed the visuals and confirmed component mappings. I have permission to use and share these materials.',
            'Under Who can study this lesson?, choose Private, Institution-only if that option is offered, or Public.',
            'Choose Publish reviewed lesson.',
            'After the release exists, use Present published lesson or Study published lesson.',
            'To invite learners, open the published lesson, choose Create lesson link, then copy the Lesson sharing link or the Lesson code.',
          ),
        ],
      },
      {
        heading: 'Who can study the lesson',
        blocks: [
          table(
            ['Choice', 'Who can open it'],
            [
              ['Private · only me and people I deliberately invite', 'You, and learners who open a lesson link or lesson code you created'],
              ['Institution-only · members of this workspace', 'Members of this workspace, when that option is offered'],
              ['Public to everyone · listed in Discover lessons', 'Anyone. Original PDFs and notes stay private'],
            ],
          ),
          p(
            'A public lesson can show a link of the form /learn/lessons/…. If a licence is still pending, the release stays private until that step completes or you cancel public publication.',
          ),
        ],
      },
      {
        heading: 'Do this as a learner',
        blocks: [
          steps(
            'Open the teacher’s link, Discover, Join with a lesson code, or Open a lesson code.',
            'Sign in or create an account if LessonCloud asks.',
            'On Open a lesson, enter the lesson code, then choose Open lesson.',
            'Study from the first section. Your answers and progress stay individual.',
          ),
          note('A code that is not valid or has been turned off will not open the lesson.'),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'A person who was not invited cannot open a private lesson.',
            'The learner sees the reviewed release, not an unfinished draft.',
            'You can still open, present, and study the lesson after sharing.',
            'A later edit does not change the published version until you publish again.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'languages',
    title: 'Teach in another language',
    summary: 'Ask for a supported class language, then review the draft before teaching.',
    group: 'Create and teach',
    audience: 'Teachers whose class does not work in English',
    related: ['create-a-lesson', 'labels-and-studio', 'review-before-teaching', 'course-1-2'],
    practicePath: '/workspace',
    practiceLabel: 'Start a lesson in the class language',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'LessonCloud can write a lesson and AI labels in a supported class language. A fluent-looking sentence can still be wrong. You review the draft before anyone studies it.',
          ),
        ],
      },
      {
        heading: 'Supported languages',
        blocks: [
          list(
            'English',
            'Hindi',
            'Marathi',
            'Telugu',
            'Tamil',
            'Kannada',
            'Gujarati',
            'Bengali',
            'Malayalam',
            'Punjabi',
            'Odia',
            'Indonesian',
            'Malay',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'On Home, write the request in the class language, or name the language in the request.',
            'Confirm the class and outline as usual.',
            'Open the draft and read every section in that language.',
            'If you generate AI labels, read those labels in the same language.',
            'Correct any sentence a student would not understand.',
            'Study the lesson once in that language before you present.',
          ),
        ],
      },
      {
        heading: 'Home language in pair talk',
        blocks: [
          p(
            'Course 1.2 allows students to think together in their home language and share in the language of the lesson. The written lesson still needs to be clear in the class language.',
          ),
        ],
      },
      {
        heading: 'Review is stricter outside English',
        blocks: [
          list(
            'Read labels against the model. A pin can name the wrong part.',
            'Read questions against the explanation that came before them.',
            'Check classroom terms a student would actually hear in that language.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'Every section is in the language you asked for.',
            'A student in that class could read the questions aloud.',
            'Labels still sit on the parts they name.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'review-before-teaching',
    title: 'Review before teaching',
    summary: 'Check facts, answers, visuals, rights, and sharing before a class uses the lesson.',
    group: 'Create and teach',
    audience: 'Teachers',
    related: ['edit-a-draft', 'labels-and-studio', 'share-and-join', 'course-1-1', 'level-3'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to review',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A generated or quickly edited lesson can look finished and still be wrong. Review is the last private step. Do it before Present, before another person studies the lesson, and before you send a join code.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Read every learner-facing section. Correct facts, names, and units. Uncited facts need your own check.',
            'Open every question. Check the correct answer and the explanation.',
            'Open every model. Run the five-point check: correct, right level, honest, clear, allowed.',
            'Confirm each pin sits on the named part. Keep one or two hotspots for the 10-minute moment.',
            'Read every AI label again, especially if the lesson is not in English.',
            'Check image and model credits, licences, and source attribution.',
            'Remove music, constant spinning, and labels you will not use.',
            'If you attached your own source, confirm the lesson follows it.',
            'Study the lesson once from start to finish.',
            'Present the ten-minute sequence as you would in class.',
            'Open Review & share. Tick the four statements only after the matching check is done.',
            'Choose who can study the lesson, then publish the reviewed release.',
          ),
        ],
      },
      {
        heading: 'Stop and fix if',
        blocks: [
          list(
            'A question can be answered without the lesson.',
            'A label names a part the pin does not touch.',
            'A model or image has no credit when the source requires one.',
            'The draft still contains teacher notes in the learner explanation.',
            'The model is shown before the class has predicted.',
            'You cannot say who will be able to open the lesson after you share it.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can teach the lesson without finding a new error in the first minute.',
            'The four Review & share statements are true, not only ticked.',
            'The lesson is still private until you choose to publish.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'progress-and-discover',
    title: 'Progress and Discover',
    summary: 'Learners see saved study. Teachers keep private drafts out of Discover.',
    group: 'Create and teach',
    audience: 'Learners and teachers',
    related: ['study-a-lesson', 'share-and-join', 'level-3'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson, then check progress or Discover',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'My progress shows study activity for learner accounts. A teacher who opens /workspace/progress sees Teaching workspace instead, with a link to Teaching materials. Discover lessons shows public lessons. Experience Gallery shows 3D models. Neither Discover nor Progress is an Academy level or a certificate.',
          ),
          image(
            '/docs/discover.png',
            'Discover lessons listing public lessons with Study lesson buttons',
            'Discover lessons lists public lessons. A private draft stays in Teaching materials or My lessons.',
          ),
        ],
      },
      {
        heading: 'Do this as a learner',
        blocks: [
          steps(
            'Study a lesson and use Save & continue.',
            'Open My progress.',
            'Find the lesson and check the completed sections.',
            'If nothing was saved, study one section again and reload Progress.',
          ),
        ],
      },
      {
        heading: 'Do this as a teacher',
        blocks: [
          steps(
            'Keep unfinished work in Teaching materials.',
            'Publish only after Review & share, then create a lesson link if learners need a code.',
            'Open Discover and confirm that a private draft does not appear there.',
            'If a lesson is missing from Discover, check whether it is still private or institution-only.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can tell Progress, Discover, and the lessons list apart.',
            'A private draft stays in the owner’s materials list.',
            'A studied lesson shows the sections the learner finished.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'model-lab',
    title: '3D Model Lab and Library',
    summary: 'Find, upload, and open a 3D model, check it, then move around it.',
    group: 'Models and sources',
    audience: 'Teachers and anyone preparing a model',
    related: ['labels-and-studio', 'scene-builder', 'course-1-1', 'level-2'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Open 3D Model Lab',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Library holds your private 3D models. 3D Model Lab is where you upload a file, choose from the model library, search Sketchfab, or start with a practice model such as Layers of the Earth or the DNA double helix. A model starts private. A Sketchfab model still needs its licence and credit.',
          ),
          image(
            '/docs/library.png',
            'Library page for private 3D models with Add model',
            'Library is the private model store. Add a GLB of at most 200 MB, or find a model on Sketchfab.',
          ),
          image(
            '/docs/model-lab.png',
            '3D Model Lab dialog with upload, library, Sketchfab, and practice models',
            '3D Model Lab opens a chooser: Upload a file, Model library, or Sketchfab, plus practice models.',
          ),
        ],
      },
      {
        heading: 'Which type of model fits your lesson?',
        blocks: [
          modelTypes,
          note('Rotating a static model changes your view. Playing an animation shows a sequence. For a simulation, ask students to predict what will happen before they change an input in Scene Builder.'),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open 3D Model Lab.',
            'Upload a file, choose Model library, search Sketchfab, or open a practice model.',
            'Wait until the model is ready. A large file can take longer.',
            'Orbit, zoom, and pan until you can see the parts the lesson will name.',
            'Run the five-point check: correct, right level, honest, clear from the back row, and allowed with credit.',
            'Turn off labels and motion you will not use.',
            'If you will teach with the model, save it to the library.',
          ),
        ],
      },
      {
        heading: 'Files and size',
        blocks: [
          list(
            'Library upload: a self-contained GLB of at most 200 MB.',
            'Annotation studio import: GLB, glTF with buffers and textures, OBJ with MTL, STL, PLY, FBX, DAE, 3MF, and Sketchfab ZIP.',
            'If a file fails, export a GLB from the original tool and try again.',
          ),
        ],
      },
      {
        heading: 'Camera habits',
        blocks: [
          list(
            'Start from a view the class can recognise.',
            'Use a standard angle when you need to compare two views.',
            'Reset the camera if you get lost inside the model.',
            'Do not label a part you cannot currently see.',
            'Keep the model still while students think. Movement can give the answer away.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The model matches the textbook for this class.',
            'The back row can see the key part.',
            'You can say what is not real: size, colour, or missing parts.',
            'The credit and licence are known if someone else made the model.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          p('Open Troubleshooting, then The model will not open.'),
        ],
      },
    ],
  },
  {
    slug: 'labels-and-studio',
    title: 'Labels and the annotation studio',
    summary: 'Add, move, and review labels. Open one cue at a time in class.',
    group: 'Models and sources',
    audience: 'Teachers preparing a model for a lesson',
    related: ['model-lab', 'review-before-teaching', 'course-1-3', 'study-a-lesson'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Label a model',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A label is a numbered pin on the model plus a short explanation. Learners select a pin and read what that part does. A pin in the wrong place teaches the wrong thing. In class, open one hotspot at a time.',
          ),
        ],
      },
      {
        heading: 'Add labels by hand',
        blocks: [
          steps(
            'Open the model in 3D Model Lab or the annotation studio.',
            'Choose + Add Label, then click the part the label describes.',
            'Write a short label and a learner-facing explanation.',
            'Drag the pin if it missed the part.',
            'Use undo if you place a pin by mistake.',
            'Save. Open the model again and confirm the pins are still there.',
          ),
        ],
      },
      {
        heading: 'AI labels',
        blocks: [
          steps(
            'In the Labels panel, choose Generate with AI.',
            'Add the lesson topic and class if you know them.',
            'Read every suggested label. Tick only the ones you want.',
            'Check that each pin sits on the part it names.',
            'Rewrite any label that is vague, too long, or wrong for the class.',
          ),
          note('AI labels can contain mistakes, especially outside English. Read them before teaching.'),
        ],
      },
      {
        heading: 'Other studio tools',
        blocks: [
          list(
            'Guide: a checklist for navigation, points, effects, animation, lighting, quiz, details, preview, and export.',
            'Quiz: identify or locate questions that use the labelled points. These are practice, not a platform exam.',
            'Camera: save the opening angle and capture a thumbnail.',
            'Lighting: set key light and ambient fill, then save.',
            'Animation: play, pause, seek, loop, and set speed when the model has clips.',
            'Details: title, author, subject, summary, and model credit or licence.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'Every pin sits on the part it names.',
            'Explanations are short enough to read while looking at the model.',
            'Only the labels you will open in class are needed.',
            'Colour is not the only cue. A label or arrow is there as well.',
            'Credits and licence are filled in when the model came from someone else.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'scene-builder',
    title: 'Scene Builder',
    summary: 'Arrange more than one object into a guided 3D scene, save it, and use it in a lesson.',
    group: 'Models and sources',
    audience: 'Teachers who need a relationship, not only one model',
    related: ['model-lab', 'vr-and-ar', 'course-1-2', 'create-a-lesson', 'level-2'],
    practicePath: '/workspace/scene-builder',
    practiceLabel: 'Open Scene Builder',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Use Scene Builder when one model is not enough, or when the class should see how objects sit together. Course 1.2 uses the Sun, Earth, and Moon for this reason: the phases depend on where you stand. You can add a model, a sphere, box, cone, cylinder, or ring, then capture camera views with teaching notes. Experience Gallery holds ready-made examples you can rotate and inspect.',
          ),
          image(
            '/docs/scene-builder.png',
            'Scene Builder empty scene with Add model and camera controls',
            'Scene Builder starts empty. Add a model, try Earth and Moon, then Save to Library.',
          ),
          image(
            '/docs/gallery.png',
            'Experience Gallery with subject filters and model cards',
            'Experience Gallery lists models you can rotate, zoom, and inspect with markers.',
          ),
        ],
      },
      {
        heading: 'When to use it',
        blocks: [
          table(
            ['Need', 'Use'],
            [
              ['One object, such as a heart or a gear', '3D Model Lab'],
              ['A relationship, such as Earth and Moon', 'Scene Builder'],
              ['A ready example to inspect first', 'Experience Gallery'],
            ],
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open Experience Gallery and look at one example.',
            'Open Scene Builder.',
            'Add a model, or try Earth and Moon. Primitive shapes are also available.',
            'Arrange them so the class can see the relationship you want to teach.',
            'Choose Save to Library.',
            'Choose Use in lesson, then open that lesson and confirm the scene appears.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The scene has a teaching purpose.',
            'You can reopen it from the library after a refresh.',
            'The lesson that uses it still opens in Study and Present.',
            'The class can tell which object is which from the back row.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'higher-education',
    title: 'College and university teaching',
    summary: 'Use a 3D model to test a prediction in a lecture, guide a lab or examine evidence in a seminar.',
    group: 'Create and teach',
    audience: 'College faculty, university lecturers and teaching assistants',
    related: ['create-a-lesson', 'sources-and-folders', 'present-a-lesson', 'study-a-lesson'],
    practicePath: '/workspace/lessons?create=1',
    practiceLabel: 'Plan a session in LessonCloud',
    sections: [
      {
        heading: 'Set the course level',
        blocks: [
          p('Open the lesson planner. Give the programme, year or semester, time available and one task students should be able to do at the end. Add your course notes or a paper you have permission to use.'),
          note('Example request — Plan a 50-minute lab for first-year mechanical engineering students. Use a 3D gear pair to predict speed and direction. Ask students to check the prediction by counting turns.'),
        ],
      },
      {
        heading: 'Choose the activity',
        blocks: [
          table(['Setting', 'Before showing the model', 'What students produce'], [
            ['Undergraduate lecture', 'Ask students to sketch the path of blood through the heart.', 'A corrected sketch with a reason for each change.'],
            ['Diploma lab', 'Ask how many turns a 36-tooth gear makes when a 12-tooth driver turns three times.', 'A table of predicted and observed turns, including direction.'],
            ['Postgraduate seminar', 'Choose a figure from a paper and ask which claim it supports.', 'An annotated view and a short account of what the model cannot establish.'],
          ]),
        ],
      },
      {
        heading: 'Teach and review',
        blocks: [
          steps('Preview the model and check its labels, scale and assumptions against the course material.',
            'Give students time to predict before revealing the explanation. In a large lecture, ask pairs to compare answers.',
            'Share the reviewed lesson with the class. Ask each student to apply the idea to a different example.'),
          p('If the model cannot move, use two saved views and have students explain the change between them.'),
        ],
      },
    ],
  },
  {
    slug: 'vr-and-ar',
    title: 'VR and AR in class',
    summary:
      'Open a model or scene in a headset, a phone in Cardboard, or on a real table in AR — and what research says about when it helps.',
    group: 'Models and sources',
    audience: 'Teachers who already use a model or scene and want students to step inside it',
    related: ['scene-builder', 'model-lab', 'present-a-lesson', 'course-1-3'],
    practicePath: '/workspace/experience-gallery',
    practiceLabel: 'Try it in Experience Gallery',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Every 3D model and scene in LessonCloud can now open in virtual reality (VR) or augmented reality (AR). In VR, the student stands in front of the model or scene in a calm room and can walk around it. In AR, the phone camera shows the real classroom and the model sits on a real table or floor.',
          ),
          p(
            'Labels, numbered notes, tour steps and simulation controls come with it. A circuit still has its switch and voltage buttons. A tour still has Previous and Next.',
          ),
          note(
            'VR and AR are for short moments, not whole lessons. Most research below found that the lesson around the headset matters more than the headset.',
          ),
        ],
      },
      {
        heading: 'What works on which device',
        blocks: [
          table(
            ['Device', 'What you get', 'How students select things'],
            [
              ['Headset: Meta Quest, Pico, Apple Vision Pro', 'VR, and AR on the real table (Quest passthrough)', 'Point and press the trigger, or pinch. Thumbstick to walk and turn.'],
              ['Android phone in a Cardboard viewer', 'VR in split screen', 'Look at a label or button for a moment, or tap the screen.'],
              ['iPhone in a Cardboard viewer', 'VR in split screen, using the motion sensor', 'Look at it for a moment, or tap. Allow motion access when asked.'],
              ['Android phone or tablet with ARCore', 'AR on a real table or floor, with labels and controls', 'Tap the floor to place. Buttons turn, resize, move and switch to real size.'],
              ['iPhone or iPad', 'AR in Apple’s viewer', 'The shape only: no labels, notes or simulation controls.'],
              ['Laptop or desktop', 'A QR code that starts AR or VR on a phone or headset with one tap', '—'],
            ],
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open the model, scene or lesson on the device the students will use.',
            'Choose VR, Cardboard or AR at the corner of the 3D view. On a laptop, choose VR / AR, pick AR or VR, scan the QR code and tap once to start.',
            'In AR, point at a table or the floor and tap. Start at Table size; switch to Real size when the real scale is the point, such as a skeleton or a heart.',
            'Give one job before the headset goes on: “Find the part where the current is strongest.”',
            'Choose Exit on the panel, or the Exit button at the top of the screen, when the job is done.',
            'Ask students to explain what they saw in their own words, out loud or on paper.',
          ),
        ],
      },
      {
        heading: 'Plan the moment',
        blocks: [
          list(
            'Keep it short: three to five minutes in a headset is plenty for one idea.',
            'Pair students: one wears the headset and describes; the other asks questions and writes.',
            'Show the same view on the class screen first, so students know what to look for.',
            'Stop and summarise after each part. Students learned more in VR when they paused to put each part into their own words (Parong and Mayer, 2018).',
            'Leave out extras. A rich room or many moving parts can pull attention away from the idea (Makransky and others, 2019).',
          ),
        ],
      },
      {
        heading: 'What the research says',
        blocks: [
          p(
            'In plain words, the research is encouraging but mixed. Students usually enjoy VR and AR more. Learning gains depend on how the moment is designed and on what happens before and after it.',
          ),
          sources(
            {
              cite: 'Merchant and others, 2014',
              title: 'Effectiveness of virtual reality-based instruction on students’ learning outcomes in K-12 and higher education: A meta-analysis',
              url: 'https://doi.org/10.1016/j.compedu.2013.07.033',
              finding:
                'Across studies of desktop games, simulations and virtual worlds in schools and universities, students learned more on average than with other teaching. These were mostly screen-based, not headsets.',
            },
            {
              cite: 'Wu, Yu and Gu, 2020',
              title: 'Effectiveness of immersive virtual reality using head-mounted displays on learning performance: A meta-analysis',
              url: 'https://doi.org/10.1111/bjet.13023',
              finding:
                'Headsets did better than non-immersive teaching, but only by a small amount on average. How it was used made a difference.',
            },
            {
              cite: 'Makransky, Terkildsen and Mayer, 2019',
              title: 'Adding immersive virtual reality to a science lab simulation causes more presence but less learning',
              url: 'https://doi.org/10.1016/j.learninstruc.2017.12.007',
              finding:
                'With 52 university students, the headset version felt more real but students learned less and showed a heavier mental load than on a desktop. More immersion is not always better.',
            },
            {
              cite: 'Parong and Mayer, 2018',
              title: 'Learning science in immersive virtual reality',
              url: 'https://doi.org/10.1037/edu0000241',
              finding:
                'Students enjoyed a VR biology lesson more than a slideshow but did not learn more from it. Asking them to summarise after each part of the VR lesson improved their learning.',
            },
            {
              cite: 'Garzón and Acevedo, 2019',
              title: 'Meta-analysis of the impact of Augmented Reality on students’ learning gains',
              url: 'https://doi.org/10.1016/j.edurev.2019.04.001',
              finding:
                'Across 64 studies with about 4,700 students, AR lessons had a medium positive effect on learning compared with other teaching.',
            },
            {
              cite: 'Akçayır and Akçayır, 2017',
              title: 'Advantages and challenges associated with augmented reality for education: A systematic review of the literature',
              url: 'https://doi.org/10.1016/j.edurev.2016.11.002',
              finding:
                'Across 68 studies, the most reported benefits of AR were better learning and motivation. The most reported problems were technical and usability problems — so test the device before class.',
            },
            {
              cite: 'Minocha, Tudor and Tilling, 2017',
              title: 'Affordances of mobile virtual reality and their role in learning and teaching',
              url: 'https://doi.org/10.14236/ewic/HCI2017.44',
              finding:
                'A study of phone-based VR (Google Expeditions, with Cardboard-style viewers) in schools. It describes what phone VR offers a class, such as a first-person view of places students cannot visit. The same team noted that teachers need training and resources for it to be taken up.',
            },
          ),
          note(
            'These studies used other software, not LessonCloud. Treat them as guidance on how to plan the moment, not as proof that LessonCloud raises marks.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You tried the model or scene on the same device before class.',
            'Students know their one job before the headset goes on.',
            'Every student who cannot or should not use a headset can follow on the class screen or in AR on a phone.',
            'Students explain what they saw afterwards.',
            'You follow the headset maker’s age and safety guidance, and students stop if they feel dizzy or unwell.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          table(
            ['Problem', 'Try this'],
            [
              ['No VR or AR button', 'The device or browser does not support it. On a laptop, use the QR code. On a headset, use its built-in browser.'],
              ['AR shows no ring on the floor', 'Move the phone slowly over a well-lit table or floor with some texture. Plain white surfaces are hard to detect.'],
              ['Cardboard does not move with my head', 'Allow motion access when the phone asks. On iPhone, reload the page and choose Cardboard again.'],
              ['A private lesson will not open on the headset', 'Sign in to LessonCloud in the headset or phone browser first.'],
              ['iPhone AR has no labels', 'Apple’s AR viewer shows the shape only. Use VR or Cardboard for labels and controls.'],
            ],
          ),
        ],
      },
    ],
  },
  {
    slug: 'sources-and-folders',
    title: 'Sources and folders',
    summary: 'Add your own files, organise them, and use them when planning a lesson.',
    group: 'Models and sources',
    audience: 'Teachers using their own material',
    related: ['create-a-lesson', 'languages', 'level-3'],
    practicePath: '/workspace/sources',
    practiceLabel: 'Open My sources',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'My sources holds documents, notes, reference links, and images. Library holds 3D models. Teaching materials holds lessons. Keep those three places separate. Sources stay private: only you can access the originals. You can select up to 20 ready files for one lesson.',
          ),
          image(
            '/docs/sources.png',
            'My sources page with Add material and a private-originals notice',
            'My sources keeps notes, documents, and references in one private place. Add material to upload a file.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open My sources and choose Add material.',
            'Upload a file you have the right to use. Accepted files: PDF, PNG, JPEG, WebP, plain text, Word (.docx), and PowerPoint (.pptx). Each file must be at most 10 MB.',
            'Give the file a name you will recognise later.',
            'Wait until extraction finishes. A failed source cannot be used as lesson evidence.',
            'When you plan a lesson, attach the source.',
            'After the draft is written, check that the lesson uses the source and does not invent a conflicting fact.',
          ),
          note(
            'Original PDFs and notes stay private even if you later publish the lesson. Learners see the approved lesson content, not your source files.',
          ),
        ],
      },
      {
        heading: 'Folders',
        blocks: [
          p(
            'Folders can hold subfolders. Teaching materials, Library, and My sources each keep their own folder tree. You can add an item to more than one folder, or move it. Removing a folder keeps the files and lifts its subfolders up.',
          ),
          steps(
            'Create a folder for the class or the unit.',
            'Move or add the lesson, model, and sources that belong together.',
            'Use search and breadcrumbs to get back to the folder.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'The source finished extracting.',
            'The lesson follows the source and does not contradict it.',
            'The original file is still private after you share the lesson.',
          ),
        ],
      },
      {
        heading: 'If something fails',
        blocks: [
          p('Open Troubleshooting, then A source will not upload.'),
        ],
      },
    ],
  },
  {
    slug: 'glossary',
    title: 'Glossary',
    summary: 'Short meanings for Academy, classroom, and LessonCloud words.',
    group: 'Reference',
    audience: 'Everyone',
    related: ['overview', 'learning-paths', 'troubleshooting'],
    sections: [
      {
        heading: 'Academy',
        blocks: [
          list(
            'Academy: the public learning-path and docs site. The course drafts call it LessonCloud Teacher Academy.',
            'Learning path: the ordered set of levels and modules.',
            'Level: a chapter of the path. Level 1 is named Explorer in the course drafts. Level 2 and Level 3 names are pending.',
            'Explorer: the draft name for Level 1.',
            'Course 1.1, 1.2, 1.3: the three two-hour Explorer teacher courses.',
            'Module: one skill or one course inside a level.',
          ),
        ],
      },
      {
        heading: 'Classroom words',
        blocks: [
          list(
            'Three-question test: is something hidden, does position matter, do students mix up the drawing and the real thing?',
            'Five-point check: correct, right level, honest, clear, allowed.',
            'Ten-minute plan: Ask, Predict, Explore, Explain, Check.',
            'Question ladder: Notice, Predict, Explain, Challenge.',
            'First wait: the pause after your question. Second wait: the pause after a student stops talking.',
            'Hook: the opening question that the lesson will answer.',
            'Hotspot: one label opened when the class needs it.',
          ),
        ],
      },
      {
        heading: 'LessonCloud',
        blocks: [
          list(
            'Workspace: the signed-in LessonCloud app, starting at Home.',
            'Teaching materials: the teacher list of drafts and published lessons. Learners see My lessons.',
            'Draft: a private lesson you can still edit.',
            'Planner: the six-step review that confirms prompt, format, audience, models, outline, and the written lesson.',
            'Quickstart: a ready topic on Home, such as Photosynthesis or The human heart.',
            'Slide templates: the eight classroom layouts used by slide lessons.',
            'Section: one part of a lesson, such as an explanation, a model, or a question.',
            'Study: the learner path through a lesson.',
            'Present: the teacher-led classroom path.',
            'Library: private 3D models.',
            '3D Model Lab: the place to open, upload, or find a model.',
            'Annotation studio: the editor for labels, quizzes, camera, lighting, and animation.',
            'Scene Builder: the place to arrange a guided 3D experience.',
            'Experience Gallery: ready-made 3D models you can rotate and inspect.',
            'My sources: PDFs, slides, notes, links, and images.',
            'Lesson code: a way for a learner to open a shared lesson.',
            'Review & share: the lesson panel where you confirm the four checks and publish.',
            'Release: the published version created by Review & share.',
            'Create lesson link: the published-lesson action that makes a Lesson sharing link and a Lesson code.',
            'Discover lessons: public lessons you can study.',
            'Progress: saved study activity for learners. Teachers see Teaching workspace on that page.',
            'Docs: short in-app guides at /workspace/docs. Academy holds the longer handbook.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can say which words belong to Academy and which belong to LessonCloud.',
            'You can explain the three-question test and the five-point check in your own words.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'What to try when Academy, sign-in, lessons, models, study, or sharing fails.',
    group: 'Reference',
    audience: 'Everyone',
    related: ['accounts', 'create-a-lesson', 'model-lab', 'share-and-join', 'study-a-lesson'],
    sections: [
      {
        heading: 'I cannot find a page on Academy',
        blocks: [
          steps(
            'Open Docs or Learning path and choose the article again.',
            'Check the address. Level pages use level-1, level-2, and level-3.',
            'Course pages use course-1-1, course-1-2, and course-1-3.',
            'If the page still fails, reload once. Academy does not need you to sign in.',
          ),
        ],
      },
      {
        heading: 'I cannot sign in',
        blocks: [
          steps(
            'Check that you are on the main LessonCloud site, not Academy.',
            'Try the same email you used to create the account.',
            'If Google sign-in fails, use email if you have a password.',
            'After sign-in, open /workspace. If you land on the public home page, sign in again.',
          ),
        ],
      },
      {
        heading: 'The lesson was not created',
        blocks: [
          steps(
            'Confirm you sent a topic, not an empty request.',
            'Finish every planner step. A draft is saved after the planner, not before.',
            'Open Teaching materials or My lessons and search for the topic.',
            'If the planner closed, start again from Home. A draft exists only when you can open it.',
          ),
        ],
      },
      {
        heading: 'The model will not open',
        blocks: [
          steps(
            'Wait until the upload or library load finishes.',
            'Library uploads must be a self-contained GLB of at most 200 MB.',
            'Try a GLB export if the original file fails.',
            'If a Sketchfab model fails, check that Sketchfab access is available for the site.',
            'Reset the camera if the model is open but off-screen.',
          ),
        ],
      },
      {
        heading: 'A source will not upload',
        blocks: [
          steps(
            'Check the file type: PDF, PNG, JPEG, WebP, plain text, Word, or PowerPoint.',
            'Check the 10 MB limit.',
            'Wait until extraction finishes before you attach the source to a lesson.',
          ),
        ],
      },
      {
        heading: 'Study or share is blocked',
        blocks: [
          steps(
            'If a section shows review required, return to the draft and confirm it.',
            'If a learner cannot open the lesson, check that a reviewed release exists and that the learner used the current link or lesson code.',
            'If a lesson code is rejected, ask the teacher whether the code was turned off or replaced.',
            'If Discover does not show the lesson, check whether it is still private or institution-only.',
            'If Progress is empty, study a section and use Save & continue.',
            'If a teacher opens /workspace/progress and sees Teaching workspace, that is expected. Learner progress is on learner accounts.',
          ),
        ],
      },
      {
        heading: 'Present or language is wrong',
        blocks: [
          steps(
            'If Present shows the wrong section, use the section picker and return to the start.',
            'If the class cannot see the key part, zoom in and open only one label.',
            'If the draft is in the wrong language, write the request again and name the class language.',
            'If labels look fluent but name the wrong part, correct them in the studio before class.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You tried the steps for the problem you actually have.',
            'If the problem remains, you can say which screen failed: sign-in, planner, model, source, study, or share.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'update-levels',
    title: 'Updating certification levels',
    summary: 'How editors replace pending Level 2 and Level 3 names after the official ladder is confirmed.',
    group: 'Reference',
    audience: 'Editors and maintainers',
    related: ['certification-levels', 'learning-paths', 'glossary'],
    sections: [
      {
        heading: 'Where the path lives',
        blocks: [
          p(
            'Level labels and modules live in apps/academy-app/lib/catalog.ts. Handbook articles live in apps/academy-app/lib/docs.ts. Explorer courses live in apps/academy-app/lib/explorer-courses.ts. Change the files, then check the site.',
          ),
        ],
      },
      {
        heading: 'When official names arrive',
        blocks: [
          steps(
            'Write down the official name, order, audience, and entry rule for every level.',
            'Update CERTIFICATION_LEVELS. Keep each id stable unless a level is removed.',
            'Add or remove levels if the official ladder is not three steps.',
            'Remap each module levelId to the official syllabus.',
            'Keep Explorer on Level 1 unless a later official name replaces it.',
            'Update the Level 2 and Level 3 articles when those names are confirmed.',
            'Update Certification levels, How the learning path works, Glossary, and docs/ACADEMY.md.',
            'Remove “name pending” copy for a level only after that level’s official name is published.',
            'Run the Academy typecheck and build, then open every level page and every changed article.',
          ),
        ],
      },
      {
        heading: 'Public rules to keep',
        blocks: [
          list(
            'Public copy may use Explorer for Level 1, because the course drafts name it.',
            'Level 2 and Level 3 must still say that names are pending until those names are published.',
            'Only the registered two-day workshop awards an Academy certificate. Self-study articles do not.',
          ),
        ],
      },
      {
        heading: 'What not to do',
        blocks: [
          list(
            'Do not invent Level 2 or Level 3 titles in page copy.',
            'Only the registered two-day workshop awards an Academy certificate. Self-study articles do not.',
            'Do not reuse a level id for a different official level.',
            'Do not leave a module pointing at a deleted article.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'Every level page and every changed article still opens.',
            'Level 2 and Level 3 still say that names are pending, unless those names are published.',
            'Only the registered two-day workshop awards an Academy certificate. Self-study articles do not.',
          ),
        ],
      },
    ],
  },
];

export const ACADEMY_DOCS: AcademyDoc[] = [...HANDBOOK_DOCS, ...EXPLORER_COURSES];

export const DOC_GROUPS = [
  'Start here',
  'Learning path',
  'Teacher courses',
  'Create and teach',
  'Models and sources',
  'Reference',
] as const;

export const DOC_ORDER = [
  'overview',
  'getting-started',
  'accounts',
  'academy-site',
  'learning-paths',
  'certification-levels',
  'level-1',
  'course-1-1',
  'course-1-2',
  'course-1-3',
  'create-a-lesson',
  'lesson-planner',
  'edit-a-draft',
  'study-a-lesson',
  'level-2',
  'model-lab',
  'labels-and-studio',
  'scene-builder',
  'vr-and-ar',
  'higher-education',
  'present-a-lesson',
  'share-and-join',
  'level-3',
  'sources-and-folders',
  'languages',
  'review-before-teaching',
  'progress-and-discover',
  'glossary',
  'troubleshooting',
  'update-levels',
] as const;

function orderedDocs(): AcademyDoc[] {
  return DOC_ORDER.map((slug) => docBySlug(slug)).filter(
    (doc): doc is AcademyDoc => Boolean(doc),
  );
}

export function docBySlug(slug: string): AcademyDoc | undefined {
  return ACADEMY_DOCS.find((doc) => doc.slug === slug);
}

export function docsInGroup(group: AcademyDoc['group']): AcademyDoc[] {
  return orderedDocs().filter((doc) => doc.group === group);
}

export function docNeighbors(slug: string): {
  previous: AcademyDoc | null;
  next: AcademyDoc | null;
} {
  const docs = orderedDocs();
  const index = docs.findIndex((doc) => doc.slug === slug);
  return {
    previous: index > 0 ? (docs[index - 1] ?? null) : null,
    next: index >= 0 && index < docs.length - 1 ? (docs[index + 1] ?? null) : null,
  };
}
