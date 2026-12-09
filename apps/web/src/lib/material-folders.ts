export interface FolderNode {
  id: string;
  title: string;
  parentId?: string | null;
  scope?: string;
}
export function orderFolders<T extends FolderNode>(folders: T[]): T[] {
  const result: T[] = [],
    seen = new Set<string>();
  const walk = (parentId: string | null) => {
    for (const f of folders.filter((f) => (f.parentId ?? null) === parentId)) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      result.push(f);
      walk(f.id);
    }
  };
  walk(null);
  for (const f of folders) if (!seen.has(f.id)) result.push(f);
  return result;
}
export function folderPath(folders: FolderNode[], id: string): FolderNode[] {
  const path: FolderNode[] = [],
    seen = new Set<string>();
  let next = folders.find((f) => f.id === id);
  while (next && !seen.has(next.id)) {
    seen.add(next.id);
    path.unshift(next);
    next = folders.find((f) => f.id === next!.parentId);
  }
  return path;
}
export function folderLabel(folders: FolderNode[], id: string, showWorkspace = false) {
  const scope = folders.find((f) => f.id === id)?.scope;
  const prefix =
    showWorkspace && scope && scope !== 'all'
      ? ({ lesson: 'Lessons', source: 'Sources', model: '3D assets' }[scope] ?? '')
      : '';
  const path = folderPath(folders, id)
    .map((f) => f.title)
    .join(' / ');
  return prefix ? `${prefix} · ${path}` : path;
}
export function isFolderWithin(folders: FolderNode[], id: string, parentId: string) {
  return folderPath(folders, id).some((f) => f.id === parentId);
}
