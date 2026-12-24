/** "Abhi Mitra" → "Abhi's Workspace". Persona no longer changes the name. */
export function personalWorkspaceName(fullName: string, _persona?: 'teacher' | 'learner') {
  const first = fullName.trim().split(/\s+/)[0] || fullName.trim() || 'My';
  return `${first.slice(0, 100)}'s Workspace`;
}

export function workspaceDisplayName(
  workspace: { kind: string; name: string },
  fullName: string,
  persona: 'teacher' | 'learner',
) {
  if (workspace.kind !== 'personal') return workspace.name;
  // Names given automatically by earlier signups; show them in today's form.
  const full = fullName.trim();
  const defaults = [
    `${full}'s learning`.slice(0, 120),
    `${full}'s Teaching Workspace`,
    `${full}'s Learning Workspace`,
    personalWorkspaceName(full, persona),
  ];
  return defaults.some(name => name.toLowerCase() === workspace.name.toLowerCase())
    ? personalWorkspaceName(full, persona)
    : workspace.name;
}
