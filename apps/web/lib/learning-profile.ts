'use client';

import { useSession } from './session';
import { workspaceDisplayName } from './workspace-name';

// Derive the UI from the same authenticated snapshot as the permission checks.
export function useLearningProfile() {
  const { session } = useSession();
  if (!session) return null;
  const { tenant, user } = session;
  const persona = user.permissions.includes('learning:manage') ? 'teacher' : 'learner';
  return {
    persona,
    workspace: {
      ...tenant,
      name: workspaceDisplayName(tenant, user.fullName, persona),
    },
  };
}
