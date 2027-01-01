/** A closed vocabulary. Never send URLs, document names, prompts or error messages. */
export const events = [
  'home_opened', 'planner_opened', 'lesson_requested', 'grade_requested', 'grade_with_files',
  'outline_ready', 'outline_failed', 'lesson_presented', 'lesson_editor_opened',
  'model_lab_opened', 'simulation_builder_opened', 'library_opened', 'discover_opened',
] as const;
export type ActivityEvent = typeof events[number];

export function pageEvent(path: string): ActivityEvent | undefined {
  switch (path.split('/')[2] ?? '') {
    case '': return 'home_opened';
    case 'create': return 'planner_opened';
    case 'drafts': return 'lesson_editor_opened';
    case 'model-lab': return 'model_lab_opened';
    case 'scene-builder': return 'simulation_builder_opened';
    case 'library': return 'library_opened';
    case 'discover': return 'discover_opened';
  }
}

export function noteActivity(event: ActivityEvent) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lc:activity', { detail: event }));
}
