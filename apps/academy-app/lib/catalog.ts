/**
 * Academy catalog.
 *
 * Level 1 is named Explorer in the Teacher Academy course drafts.
 * Level 2, Level 3, and the final number of levels are still pending.
 * Keep ids stable. Change `label`, `name`, and `summary` when names are confirmed.
 */

export type CertificationLevel = {
  id: string;
  order: number;
  label: string;
  name: string | null;
  summary: string;
  audience: string;
};

export type PathModule = {
  id: string;
  levelId: string;
  title: string;
  summary: string;
  docSlug: string;
};

export { ACADEMY_DOCS, DOC_GROUPS, DOC_ORDER, docBySlug, docNeighbors, docsInGroup } from './docs';
export type { AcademyDoc, DocBlock } from './docs';

export const CERTIFICATION_LEVELS: CertificationLevel[] = [
  {
    id: 'level-1',
    order: 1,
    label: 'Level 1',
    name: 'Explorer',
    summary: 'Start here. Learn when 3D helps, teach a 10-minute moment, and complete a first lesson.',
    audience: 'Teachers new to 3D, and people new to LessonCloud',
  },
  {
    id: 'level-2',
    order: 2,
    label: 'Level 2',
    name: null,
    summary: 'Work with 3D models and teach a lesson to other people.',
    audience: 'People who can already open a LessonCloud lesson',
  },
  {
    id: 'level-3',
    order: 3,
    label: 'Level 3',
    name: null,
    summary: 'Bring your own material, review a lesson carefully, and prepare to teach it.',
    audience: 'People who already teach with LessonCloud',
  },
];

export const PATH_MODULES: PathModule[] = [
  {
    id: 'start',
    levelId: 'level-1',
    title: 'Know the two LessonCloud sites',
    summary: 'Learn what Academy is for, and what only the main LessonCloud app can do.',
    docSlug: 'overview',
  },
  {
    id: 'account',
    levelId: 'level-1',
    title: 'Create an account and open the workspace',
    summary: 'Sign in, find Home, and learn what stays private.',
    docSlug: 'accounts',
  },
  {
    id: 'course-1-1',
    levelId: 'level-1',
    title: 'Course 1.1 Your first 3D lesson',
    summary: 'Decide when 3D helps, check a model, and plan ten minutes on one screen.',
    docSlug: 'course-1-1',
  },
  {
    id: 'course-1-2',
    levelId: 'level-1',
    title: 'Course 1.2 Questions that get students talking',
    summary: 'Ask thinking questions, wait, and keep pair talk going around the model.',
    docSlug: 'course-1-2',
  },
  {
    id: 'course-1-3',
    levelId: 'level-1',
    title: 'Course 1.3 Hold attention without distraction',
    summary: 'Open with a useful hook, guide the eyes, and cut extras that pull attention away.',
    docSlug: 'course-1-3',
  },
  {
    id: 'first-lesson',
    levelId: 'level-1',
    title: 'Make a first lesson',
    summary: 'Write a request, confirm the planner, and open the saved draft.',
    docSlug: 'create-a-lesson',
  },
  {
    id: 'study-basics',
    levelId: 'level-1',
    title: 'Study that lesson',
    summary: 'Move through sections, models, and questions as a learner would.',
    docSlug: 'study-a-lesson',
  },
  {
    id: 'models',
    levelId: 'level-2',
    title: 'Prepare a 3D model',
    summary: 'Open 3D Model Lab, load a model you may use, and move the camera with control.',
    docSlug: 'model-lab',
  },
  {
    id: 'labels',
    levelId: 'level-2',
    title: 'Label the model',
    summary: 'Place pins, review AI labels, and save a studio document you can reopen.',
    docSlug: 'labels-and-studio',
  },
  {
    id: 'scenes',
    levelId: 'level-2',
    title: 'Build or reuse a 3D scene',
    summary: 'Use Scene Builder and Experience Gallery when one model is not enough.',
    docSlug: 'scene-builder',
  },
  {
    id: 'vr-ar',
    levelId: 'level-2',
    title: 'Step inside with VR or AR',
    summary: 'Open a model or scene in a headset, Cardboard or AR, and plan a short moment that research supports.',
    docSlug: 'vr-and-ar',
  },
  {
    id: 'teach',
    levelId: 'level-2',
    title: 'Present the lesson',
    summary: 'Lead a class through the visual stage without revealing answers too early.',
    docSlug: 'present-a-lesson',
  },
  {
    id: 'share',
    levelId: 'level-2',
    title: 'Share and join',
    summary: 'Choose who can learn, send a join path, and open the lesson as a learner.',
    docSlug: 'share-and-join',
  },
  {
    id: 'sources',
    levelId: 'level-3',
    title: 'Use your own material',
    summary: 'Add sources, organise folders, and make the lesson follow your files.',
    docSlug: 'sources-and-folders',
  },
  {
    id: 'languages',
    levelId: 'level-3',
    title: 'Teach in the class language',
    summary: 'Request a supported language and review the draft before teaching.',
    docSlug: 'languages',
  },
  {
    id: 'review',
    levelId: 'level-3',
    title: 'Review before teaching',
    summary: 'Check facts, answers, labels, credits, and sharing before a class uses the lesson.',
    docSlug: 'review-before-teaching',
  },
  {
    id: 'progress',
    levelId: 'level-3',
    title: 'Read progress and Discover',
    summary: 'Confirm saved study progress and keep private drafts out of discovery.',
    docSlug: 'progress-and-discover',
  },
];

export function levelById(id: string): CertificationLevel | undefined {
  return CERTIFICATION_LEVELS.find((level) => level.id === id);
}

export function modulesForLevel(levelId: string): PathModule[] {
  return PATH_MODULES.filter((module) => module.levelId === levelId);
}

export function displayLevelName(level: CertificationLevel): string {
  return level.name ? `${level.label} · ${level.name}` : level.label;
}

export const LESSONCLOUD_ORIGIN =
  process.env.NEXT_PUBLIC_LESSONCLOUD_ORIGIN ?? 'http://localhost:3000';
