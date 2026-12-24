import { modelLabPath } from './studio-paths';

export const createLessonPath = '/workspace/lessons?create=1';

export function isWorkspaceNavItemCurrent(pathname: string, _search: string, href: string) {
  if (href === modelLabPath || href === '/workspace/library')
    return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href;
}
