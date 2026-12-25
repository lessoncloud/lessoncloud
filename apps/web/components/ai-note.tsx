import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

/** The reminder shown wherever Leo (AI) writes or suggests something. */
export function AiNote({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <p className={`ai-note${className ? ` ${className}` : ''}`}>
      <Sparkles size={12} aria-hidden />
      <span>{children ?? 'Leo is AI and can make mistakes. Check it before you teach.'}</span>
    </p>
  );
}
