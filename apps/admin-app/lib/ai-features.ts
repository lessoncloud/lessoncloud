/** Names for the features in the credit records: `ai:<feature>`, `thumbnail:<what>` and `task:<kind>`. */
const LABELS: Record<string, string> = {
  'ai:lesson_writer': 'Lesson writing',
  'ai:lesson_outline': 'Lesson outline',
  'ai:lesson_focus': 'Lesson focus',
  'ai:lesson_chat': 'Questions to Leo about a lesson',
  'ai:model_plan': '3D model planning',
  'ai:home_intent': 'Understanding a prompt',
  'ai:lesson_picture': 'Lesson pictures',
  'ai:picture_plan': 'Planning pictures',
  'ai:picture_check': 'Checking pictures',
  'ai:scene_author': 'Simulations',
  'ai:studio_markers': '3D model labels',
  'ai:studio_marker_ideas': '3D model label ideas',
  'ai:voice': 'Read aloud',
  'ai:chat': 'Other AI answers',
  'thumbnail:lesson': 'Lesson covers',
  'thumbnail:scene': 'Simulation covers',
  'task:plan_generate': 'Background lesson building',
  'task:plan_revise': 'Background lesson changes',
  'task:image_generate': 'Illustrations',
  // Charged per answer as lesson writing, but refunded as a whole.
  'task:agent_turn': 'Refunds for unfinished lesson builds',
};

/** A feature without a name yet still shows up, by its own key. */
export const featureLabel = (key: string) => {
  if (LABELS[key]) return LABELS[key];
  const name = key.slice(key.indexOf(':') + 1).replaceAll('_', ' ');
  return key === 'task:other' ? 'Other background work' : name.charAt(0).toUpperCase() + name.slice(1);
};
