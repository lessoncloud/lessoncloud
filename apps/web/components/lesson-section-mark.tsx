import { BookOpen, Box, CircleHelp, Flag, Hand, Play } from 'lucide-react';
/** A section's role (Hook, 3D explore, Flipped, Check) wins over its kind when it has one. */
export function LessonSectionMark({ kind, role }: { kind: string; role?: string }) {
  const Icon =
    kind === 'exploration'
      ? Box
      : kind === 'quiz'
        ? CircleHelp
        : kind === 'recap'
          ? Flag
          : kind === 'practice'
            ? Hand
            : kind === 'introduction'
              ? Play
              : BookOpen;
  return (
    <span
      className={`lesson-section-mark mark-${kind}${role ? ` mark-role-${role}` : ''}`}
      aria-hidden="true"
    >
      <Icon size={16} strokeWidth={1.6} />
    </span>
  );
}
