import { z } from 'zod';

export const workspaceQuestions = {
  classes: z.string().trim().min(1).max(120),
  subjects: z.string().trim().min(1).max(200),
  goal: z.string().trim().min(1).max(100),
};

export const workspaceSchema = z.object({
  persona: z.enum(['teacher', 'learner']),
  ...workspaceQuestions,
});

export type WorkspaceInput = z.infer<typeof workspaceSchema>;
