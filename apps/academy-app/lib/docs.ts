/**
 * Learner-facing Academy handbook.
 *
 * Official certification names are pending. Do not invent credential titles.
 * Keep slugs stable so module links and bookmarks continue to work.
 */

export type DocBlock =
  | { type: 'p'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'list'; items: string[] }
  | { type: 'note'; text: string };

export type AcademyDoc = {
  slug: string;
  title: string;
  summary: string;
  group: 'Start here' | 'Learning path' | 'Create and teach' | 'Models and sources' | 'Reference';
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

export const ACADEMY_DOCS: AcademyDoc[] = [
  {
    slug: 'overview',
    title: 'What Academy is',
    summary: 'Academy is the guide. LessonCloud is where you make and study lessons.',
    group: 'Start here',
    audience: 'Everyone',
    related: ['getting-started', 'learning-paths', 'academy-site'],
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'LessonCloud Academy is the learning site at academy.lessoncloud.app. Use it to follow a path, read the handbook, and decide what to practise next.',
          ),
          p(
            'The main LessonCloud app is a different site. That is where you sign in, create a 3D lesson, label a model, present, and study.',
          ),
        ],
      },
      {
        heading: 'Who it is for',
        blocks: [
          list(
            'Teachers who want a clear path from a first lesson to a class.',
            'Learners who need to open and finish a shared lesson.',
            'People who already know some of LessonCloud and want the matching starting level.',
          ),
        ],
      },
      {
        heading: 'How to use it',
        blocks: [
          steps(
            'Read Getting started.',
            'Open Learning path and pick Level 1, Level 2, or Level 3.',
            'Work through that level’s modules in order.',
            'After each article, do the same task in LessonCloud.',
            'Use Glossary or Troubleshooting when you need a term or a fix.',
          ),
        ],
      },
      {
        heading: 'What Academy does not do',
        blocks: [
          list(
            'It does not create, edit, or present a lesson.',
            'It does not sign you in to LessonCloud.',
            'It does not award a certificate, badge, or exam result.',
            'It does not save your progress yet.',
          ),
          note(
            'Official certification names are pending. Level 1, Level 2, and Level 3 are temporary labels, not credentials.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'Your first hour: pick a level, sign in, and finish one small lesson.',
    group: 'Start here',
    audience: 'New visitors',
    related: ['accounts', 'level-1', 'create-a-lesson'],
    practicePath: '/learn/signup',
    practiceLabel: 'Create a LessonCloud account',
    sections: [
      {
        heading: 'What you need',
        blocks: [
          list(
            'A modern browser.',
            'A LessonCloud account for practice. Academy itself can be read without signing in.',
            'One topic you know, such as photosynthesis, the human heart, or a gear train.',
          ),
        ],
      },
      {
        heading: 'Pick a starting level',
        blocks: [
          list(
            'Level 1 if you have never made a LessonCloud lesson.',
            'Level 2 if you can already open a lesson and now need models, labels, presenting, and sharing.',
            'Level 3 if you already teach with LessonCloud and need sources, languages, review, and progress.',
          ),
          note('These levels are a holding structure. They are not credentials.'),
        ],
      },
      {
        heading: 'Do this first',
        blocks: [
          steps(
            'Create or sign in to a LessonCloud account.',
            'On Home, write one topic and class, for example “Photosynthesis for Class 7, 40 minutes”.',
            'Confirm the planner choices and wait for the draft to save.',
            'Open the draft, read every section, and correct anything that is wrong.',
            'Study the lesson once as a learner would.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can say how Academy and LessonCloud differ.',
            'You have one private draft that you have opened and reviewed.',
            'You know which level you will follow next.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'accounts',
    title: 'Accounts and signing in',
    summary: 'How to sign in, what the workspace holds, and what stays private.',
    group: 'Start here',
    audience: 'Anyone who will practise in LessonCloud',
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
            'Open LessonCloud and choose sign up or sign in.',
            'Use email and password, or Google if that option is offered.',
            'If Google sign-in is new, finish the workspace setup the site asks for.',
            'After sign-in, LessonCloud opens Home at /workspace.',
          ),
        ],
      },
      {
        heading: 'What the workspace holds',
        blocks: [
          list(
            'Home: start a lesson, open Model Lab, or continue recent work.',
            'Teaching materials or My lessons: drafts and lessons you own.',
            'Library: private 3D models.',
            'My sources: PDFs, slides, notes, links, and images.',
            'Discover: lessons and models you are allowed to explore.',
            'Progress, notifications, settings, help, and docs.',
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
    ],
  },
  {
    slug: 'academy-site',
    title: 'How this site is organised',
    summary: 'The Academy pages, and the order to use them.',
    group: 'Start here',
    audience: 'Everyone',
    related: ['overview', 'learning-paths', 'troubleshooting'],
    sections: [
      {
        heading: 'Pages',
        blocks: [
          list(
            'Home: what Academy is, the three levels, and the link to LessonCloud.',
            'Learning path: every level and its modules.',
            'A level page: the modules for that level, in order.',
            'Docs: the handbook, grouped by topic.',
            'An article: one skill, with steps, a practice link, and the next article.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Read What Academy is, then Getting started.',
            'Open Learning path and pick a level.',
            'Complete that level’s modules from top to bottom.',
            'Practise in LessonCloud before the next module.',
          ),
        ],
      },
      {
        heading: 'If a page is missing',
        blocks: [
          p(
            'An unknown level or article shows Page not found. Use Learning path or Docs to return. The current level ids are level-1, level-2, and level-3.',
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
    audience: 'Learners and teachers',
    related: ['certification-levels', 'level-1', 'level-2', 'level-3'],
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Academy has one learning path. It is split into levels so you can start at the point that matches your experience. Everyone still uses the same LessonCloud product.',
          ),
          p(
            'A level is a chapter. A module is one skill. Each module opens the handbook article that teaches that skill.',
          ),
        ],
      },
      {
        heading: 'Do this for each module',
        blocks: [
          steps(
            'Read the module title and summary on the level page.',
            'Open the article and read every section.',
            'Follow the numbered steps in LessonCloud.',
            'Use the Check this list before you continue.',
            'If something fails, open Troubleshooting before you skip ahead.',
          ),
        ],
      },
      {
        heading: 'Why practice is in LessonCloud',
        blocks: [
          p(
            'Academy does not host the lesson editor, Model Lab, Scene Builder, or the study player. Those tools need a signed-in workspace and private files.',
          ),
        ],
      },
      {
        heading: 'What will change later',
        blocks: [
          p(
            'When official certification names are confirmed, level labels and module order may change. The skill articles will stay.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'certification-levels',
    title: 'Certification levels',
    summary: 'The current placeholder levels, and what they are allowed to mean.',
    group: 'Learning path',
    audience: 'Learners, teachers, and editors',
    related: ['learning-paths', 'level-1', 'level-2', 'level-3', 'update-levels'],
    sections: [
      {
        heading: 'Names are pending',
        blocks: [
          p(
            'LessonCloud has not published official certification names, titles, or the final number of levels. Academy therefore shows Level 1, Level 2, and Level 3.',
          ),
          note('These labels are not credentials. Academy does not issue certificates in this version.'),
        ],
      },
      {
        heading: 'The current ladder',
        blocks: [
          list(
            'Level 1: people new to LessonCloud. Accounts, a first lesson, and study.',
            'Level 2: people who can already open a lesson. Models, labels, scenes, presenting, and sharing.',
            'Level 3: people who already teach with LessonCloud. Sources, languages, review, progress, and Discover.',
          ),
        ],
      },
      {
        heading: 'What a level means today',
        blocks: [
          list(
            'A place on the learning path.',
            'A temporary public label.',
            'A set of modules and articles.',
            'A practice sequence in LessonCloud.',
          ),
          p('A level is not an exam result, a badge, a licence, or proof of assessment.'),
        ],
      },
      {
        heading: 'Rules until names are confirmed',
        blocks: [
          list(
            'Public copy must say that official names are pending.',
            'Level ids stay stable after display names change, unless a level is removed.',
            'If the real ladder is not three levels, the catalog must gain or lose entries.',
            'No page may claim that Academy awards a certificate.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'level-1',
    title: 'Level 1 guide',
    summary: 'For people new to LessonCloud: sign in, make a first lesson, and study it.',
    group: 'Learning path',
    audience: 'People new to LessonCloud',
    related: ['getting-started', 'create-a-lesson', 'study-a-lesson', 'level-2'],
    practicePath: '/workspace',
    practiceLabel: 'Open LessonCloud Home',
    sections: [
      {
        heading: 'Who should start here',
        blocks: [
          p(
            'Start at Level 1 if you have not yet created a LessonCloud lesson, or if you are not sure how Academy and the workspace differ.',
          ),
        ],
      },
      {
        heading: 'Modules in order',
        blocks: [
          steps(
            'Know the two sites. Read What Academy is.',
            'Create or sign in to an account.',
            'Make a first lesson. Also read The lesson planner.',
            'Study that lesson.',
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Sign in and open Home.',
            'Create one lesson for a real topic and class you know.',
            'Open the saved draft and read every section.',
            'Study the lesson from the first section to the last.',
            'Write down one fact you would correct before teaching.',
          ),
        ],
      },
      {
        heading: 'Ready for Level 2 when',
        blocks: [
          list(
            'You can sign in and find Home, My lessons, and Library.',
            'You have one private draft that you created yourself.',
            'You can study that draft without getting lost between sections.',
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
    related: ['model-lab', 'labels-and-studio', 'present-a-lesson', 'share-and-join', 'level-3'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Open Model Lab',
    sections: [
      {
        heading: 'Who should start here',
        blocks: [
          p(
            'Start at Level 2 if you already have a LessonCloud draft and can study it. This level makes the lesson visual and usable by other people.',
          ),
        ],
      },
      {
        heading: 'Modules in order',
        blocks: [
          steps(
            'Prepare a 3D model in Model Lab or Library.',
            'Add and review labels.',
            'Optional: build a scene in Scene Builder and save it for a lesson.',
            'Present the lesson as you would in class.',
            'Share the lesson and open it once as a learner.',
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Open or upload one model you have the right to use.',
            'Add at least three labels on real parts. Move a pin if it sits in the wrong place.',
            'Attach the model or labels to a lesson section if they are not already there.',
            'Present two sections, including one question, without revealing the answer too early.',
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
          steps(
            'Add sources and organise them in folders.',
            'Create or revise a lesson in the language of the class.',
            'Review facts, answers, visuals, and rights before teaching.',
            'Check progress, and keep private drafts out of Discover.',
          ),
        ],
      },
      {
        heading: 'Practice assignment',
        blocks: [
          steps(
            'Upload one PDF, slide deck, or note that you are allowed to use.',
            'Create or revise a lesson so it follows that source.',
            'Review every quiz answer and every image or model credit.',
            'Teach or study the lesson, then open Progress and confirm what was recorded.',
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
    ],
  },
  {
    slug: 'create-a-lesson',
    title: 'Create a lesson',
    summary: 'Write a request, confirm the planner, and open the saved draft.',
    group: 'Create and teach',
    audience: 'Anyone making a first lesson',
    related: ['lesson-planner', 'edit-a-draft', 'level-1'],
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
            'On Home, name the topic, the class, and the time if you know them. Example: “Teach photosynthesis to Class 7 in 40 minutes”. You can write the request in a supported language.',
          ),
          list(
            'Name the topic.',
            'Name the class or grade if you have one.',
            'Name the length if the lesson must fit a period.',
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
            'Type the request, or choose a quick start if one matches the topic.',
            'Send the request. LessonCloud opens the planner.',
            'Confirm class, format, models, and the timed outline.',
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
          ),
        ],
      },
    ],
  },
  {
    slug: 'lesson-planner',
    title: 'The lesson planner',
    summary: 'Confirm format, class, models, outline, and presentation flow.',
    group: 'Create and teach',
    audience: 'People creating a lesson',
    related: ['create-a-lesson', 'edit-a-draft', 'present-a-lesson'],
    practicePath: '/workspace',
    practiceLabel: 'Open the planner from Home',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'The planner is the review step between a short request and a written lesson. You confirm the class, format, visuals, and outline before the draft is written. This is where you stop a wrong assumption.',
          ),
        ],
      },
      {
        heading: 'Decisions you will see',
        blocks: [
          list(
            'Format: slides or a document. Slides suit presenting. A document suits reading and study.',
            'Class: confirm the grade or group so the language and depth fit.',
            'Models: pick a 3D model, or continue without one if the topic does not need it.',
            'Outline: read the timed sections and adjust them before the lesson is written.',
            'Presentation flow: Freeform, Mystery, Story, Visual model, or Claim.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Read every section title in order.',
            'Check that the first section sets up the question or the model the class will inspect.',
            'Check that a question appears after the class has seen the evidence.',
            'Remove or rewrite a section that does not serve the class.',
            'Confirm the outline only when you would teach from it after a later fact check.',
          ),
        ],
      },
      {
        heading: 'Presentation flows',
        blocks: [
          list(
            'Freeform: the regular lesson outline.',
            'Mystery: invite a prediction before the explanation.',
            'Story: put evidence in the context of a decision.',
            'Visual model: build a system in stages.',
            'Claim: ask students to reconsider their reasoning as evidence arrives.',
          ),
          p('Choose the flow that matches the lesson. You can still edit the draft afterwards.'),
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
    related: ['create-a-lesson', 'review-before-teaching', 'study-a-lesson'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open My lessons',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'The editor shows the section outline and the current section. Change learner-facing text, questions, visuals, labels, and teaching notes. The draft stays private while you edit.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open Teaching materials or My lessons.',
            'Find the draft by title, search, or folder.',
            'Change one section at a time.',
            'Read the learner-facing text aloud. If it sounds like a teacher instruction, rewrite it for the learner.',
            'Keep answer keys out of the learner explanation until the question has been asked.',
            'If a model is missing, check the section visual before you rewrite the whole lesson.',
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
            'The draft is still private.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'study-a-lesson',
    title: 'Study a lesson',
    summary: 'Move through sections, models, and questions, and save progress.',
    group: 'Create and teach',
    audience: 'Learners and teachers checking a draft',
    related: ['create-a-lesson', 'share-and-join', 'progress-and-discover'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to study',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Study is the learner path. You read a section, inspect the visual, answer a question if there is one, and continue. Present is the classroom path, led by the teacher.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open the lesson from My lessons, a share, Discover, or a lesson code.',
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
            'If a label or visual is wrong, return to the draft.',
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
    summary: 'Lead a class through the visual stage, questions, and discussion.',
    group: 'Create and teach',
    audience: 'Teachers',
    related: ['edit-a-draft', 'study-a-lesson', 'review-before-teaching'],
    practicePath: '/workspace/lessons',
    practiceLabel: 'Open a lesson to present',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Present puts the visual on a large stage and keeps the explanation beside it. Use it when you are teaching a room. If you share your display, presenter notes on that screen can be seen.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open the reviewed lesson and choose Present.',
            'Start at the first section. Let the class look at the model or image before you explain every part.',
            'Move section by section. Use the section picker if you need to jump.',
            'For a question, let the class choose or discuss before you reveal the explanation.',
            'Open Discuss this section when you want a prompt without leaving the stage.',
            'Pause if the class needs time. Resume from the same section.',
            'Leave Present when the lesson is finished.',
          ),
        ],
      },
      {
        heading: 'Classroom habits',
        blocks: [
          list(
            'Ask the class to inspect a named part before you reveal the label.',
            'Keep the answer hidden until the class has tried.',
            'Spoken answers and paper responses still count. The presentation screen does not have to collect every answer.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'share-and-join',
    title: 'Share and join a lesson',
    summary: 'Publish a reviewed lesson, choose who can study it, and open it as a learner.',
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
            'A draft stays private until you review and publish it. Publication creates a release. Later edits stay in a new draft until you publish again.',
          ),
        ],
      },
      {
        heading: 'Do this as a teacher',
        blocks: [
          steps(
            'Open the lesson from Teaching materials or My lessons.',
            'Choose Review & share.',
            'Tick each review statement only after you have checked it: facts, quiz answers, visual mappings, and sharing rights.',
            'Choose who can study the lesson.',
            'Choose Publish reviewed lesson.',
            'After the release exists, use Present published lesson or Study published lesson.',
          ),
        ],
      },
      {
        heading: 'Who can study the lesson',
        blocks: [
          list(
            'Private: only you, and people you invite or give a lesson code.',
            'Institution-only: members of an organisation workspace, when that option is offered.',
            'Public: listed in Discover. Anyone can open the approved content. Original PDFs and notes stay private.',
          ),
          p(
            'A public lesson can show a link of the form /learn/lessons/…. Copy it only after publication finishes. If a licence is still pending, the release stays private until that step completes or you cancel public publication.',
          ),
        ],
      },
      {
        heading: 'Do this as a learner',
        blocks: [
          steps(
            'Open the teacher’s link, Discover, or Join with a lesson code.',
            'Sign in or create an account if LessonCloud asks.',
            'Enter the lesson code if you were given one, then choose Open lesson.',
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
    related: ['create-a-lesson', 'labels-and-studio', 'review-before-teaching'],
    practicePath: '/workspace',
    practiceLabel: 'Start a lesson in the class language',
    sections: [
      {
        heading: 'Supported languages',
        blocks: [
          p(
            'Lessons and AI labels can be written in English, Hindi, Marathi, Telugu, Tamil, Kannada, Gujarati, Bengali, Malayalam, Punjabi, Odia, Indonesian, or Malay.',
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
          ),
        ],
      },
      {
        heading: 'Review is stricter outside English',
        blocks: [
          p(
            'A fluent-looking sentence can still name the wrong part or use the wrong classroom term. Read labels against the model. Read questions against the explanation that came before them.',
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
    related: ['edit-a-draft', 'labels-and-studio', 'share-and-join', 'level-3'],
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
            'Open every model. Confirm each pin sits on the named part.',
            'Read every AI label again, especially if the lesson is not in English.',
            'Check image and model credits, licences, and source attribution.',
            'If you attached your own source, confirm the lesson follows it.',
            'Study the lesson once from start to finish.',
            'Present two sections as you would in class.',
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
            'You cannot say who will be able to open the lesson after you share it.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'progress-and-discover',
    title: 'Progress and Discover',
    summary: 'See saved study progress, and keep private drafts out of Discover.',
    group: 'Create and teach',
    audience: 'Learners and teachers',
    related: ['study-a-lesson', 'share-and-join', 'level-3'],
    practicePath: '/workspace/progress',
    practiceLabel: 'Open My progress',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'My progress shows study activity. Discover shows lessons and models you are allowed to explore. Neither one is an Academy level or a certificate.',
          ),
        ],
      },
      {
        heading: 'Do this for Progress',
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
        heading: 'Do this for Discover',
        blocks: [
          p(
            'A private draft should not appear in Discover. If you cannot find a lesson there, it may still be private, or it may be shared only with selected people or an institution.',
          ),
        ],
      },
      {
        heading: 'Check this',
        blocks: [
          list(
            'You can tell Progress, Discover, and My lessons apart.',
            'A private draft stays in your materials list.',
            'A studied lesson shows the sections you finished.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'model-lab',
    title: 'Model Lab and Library',
    summary: 'Find, upload, and open a 3D model, then move around it.',
    group: 'Models and sources',
    audience: 'Level 2 learners and teachers',
    related: ['labels-and-studio', 'scene-builder', 'level-2'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Open Model Lab',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Library holds your private 3D models. Model Lab is where you open a model, upload a GLB, choose from the library, or search Sketchfab. A model starts private. A Sketchfab model still needs its licence and credit.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open Model Lab.',
            'Upload a GLB, choose a saved library model, or search Sketchfab.',
            'Wait until the model is ready. A large file can take longer.',
            'Orbit, zoom, and pan until you can see the parts the lesson will name.',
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
          ),
        ],
      },
    ],
  },
  {
    slug: 'labels-and-studio',
    title: 'Labels and the annotation studio',
    summary: 'Add, move, and review labels, including AI drafts, quizzes, camera, and lighting.',
    group: 'Models and sources',
    audience: 'Level 2 learners and teachers',
    related: ['model-lab', 'review-before-teaching', 'study-a-lesson'],
    practicePath: '/workspace/model-lab',
    practiceLabel: 'Label a model',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'A label is a numbered pin on the model plus a short explanation. Learners select a pin and read what that part does. A pin in the wrong place teaches the wrong thing.',
          ),
        ],
      },
      {
        heading: 'Add labels by hand',
        blocks: [
          steps(
            'Open the model in Model Lab or the annotation studio.',
            'Choose Add Label, then click the part the label describes.',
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
            'Credits and licence are filled in when the model came from someone else.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'scene-builder',
    title: 'Scene Builder',
    summary: 'Arrange models into a guided 3D scene, save it, and use it in a lesson.',
    group: 'Models and sources',
    audience: 'Level 2 learners and teachers',
    related: ['model-lab', 'create-a-lesson', 'level-2'],
    practicePath: '/workspace/scene-builder',
    practiceLabel: 'Open Scene Builder',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'Use Scene Builder when one model is not enough, or when the class should move through a guided 3D experience. Experience Gallery holds ready-made examples.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open Experience Gallery and look at one example.',
            'Open Scene Builder.',
            'Add the models the experience needs.',
            'Arrange them so the class can see the relationship you want to teach.',
            'Save the scene to the library.',
            'Use the saved scene in a lesson, then open that lesson and confirm the scene appears.',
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
    audience: 'Level 3 learners and teachers',
    related: ['create-a-lesson', 'languages', 'level-3'],
    practicePath: '/workspace/sources',
    practiceLabel: 'Open My sources',
    sections: [
      {
        heading: 'What this is',
        blocks: [
          p(
            'My sources holds documents, notes, reference links, and images. Library holds 3D models. Teaching materials holds lessons. Keep those three places separate.',
          ),
        ],
      },
      {
        heading: 'Do this',
        blocks: [
          steps(
            'Open My sources.',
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
    ],
  },
  {
    slug: 'glossary',
    title: 'Glossary',
    summary: 'The Academy and LessonCloud terms used in this handbook.',
    group: 'Reference',
    audience: 'Everyone',
    related: ['overview', 'learning-paths', 'troubleshooting'],
    sections: [
      {
        heading: 'Academy',
        blocks: [
          list(
            'Academy: the public learning-path and docs site at academy.lessoncloud.app.',
            'Learning path: the ordered set of levels and modules.',
            'Level: a chapter of the path. Current labels are Level 1, Level 2, and Level 3.',
            'Module: one skill inside a level.',
            'Placeholder name: a temporary label used until official certification names are confirmed.',
          ),
        ],
      },
      {
        heading: 'LessonCloud',
        blocks: [
          list(
            'Workspace: the signed-in LessonCloud app, starting at Home.',
            'Draft: a private lesson you can still edit.',
            'Planner: the step that confirms class, format, models, and outline.',
            'Section: one part of a lesson, such as an explanation, a model, or a question.',
            'Study: the learner path through a lesson.',
            'Present: the teacher-led classroom path.',
            'Library: private 3D models.',
            'Model Lab: the place to open, upload, or find a model.',
            'Annotation studio: the editor for labels, quizzes, camera, lighting, and animation.',
            'Scene Builder: the place to arrange a guided 3D experience.',
            'My sources: PDFs, slides, notes, links, and images.',
            'Lesson code: a way for a learner to open a shared lesson.',
            'Release: the published version created by Review & share.',
            'Discover: lessons and models you are allowed to explore.',
            'Progress: saved study activity. It is not an Academy level or a certificate.',
          ),
        ],
      },
    ],
  },
  {
    slug: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'What to try when sign-in, lessons, models, study, or sharing fails.',
    group: 'Reference',
    audience: 'Everyone',
    related: ['accounts', 'create-a-lesson', 'model-lab', 'share-and-join'],
    sections: [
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
            'Open My lessons and search for the topic.',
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
          ),
        ],
      },
    ],
  },
  {
    slug: 'update-levels',
    title: 'Updating certification levels',
    summary: 'How editors replace placeholder names after the official ladder is confirmed.',
    group: 'Reference',
    audience: 'Editors and maintainers',
    related: ['certification-levels', 'learning-paths', 'glossary'],
    sections: [
      {
        heading: 'Where the path lives',
        blocks: [
          p(
            'Level labels and modules live in apps/academy-app/lib/catalog.ts. Handbook articles live in apps/academy-app/lib/docs.ts. Change the files, then check the site.',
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
            'Update the Level 1, Level 2, and Level 3 articles, or replace them with articles for the official names.',
            'Update Certification levels, How the learning path works, Glossary, and docs/ACADEMY.md.',
            'Remove “name pending” copy only after the official names are published.',
            'Run the Academy typecheck and build, then open every level page and every changed article.',
          ),
        ],
      },
      {
        heading: 'What not to do',
        blocks: [
          list(
            'Do not invent official titles in page copy.',
            'Do not claim that Academy issues a certificate until that process exists.',
            'Do not reuse a level id for a different official level.',
            'Do not leave a module pointing at a deleted article.',
          ),
        ],
      },
    ],
  },
];

export const DOC_GROUPS = [
  'Start here',
  'Learning path',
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
  'create-a-lesson',
  'lesson-planner',
  'edit-a-draft',
  'study-a-lesson',
  'level-2',
  'model-lab',
  'labels-and-studio',
  'scene-builder',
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
