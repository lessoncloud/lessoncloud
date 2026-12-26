import { modelLabPath } from './studio-paths';

export const createLessonPath = '/workspace/lessons?create=1';

export function isWorkspaceNavItemCurrent(pathname: string, search: string, href: string) {
  if (pathname === '/workspace/lessons') {
    const filter = new URLSearchParams(search).get('filter');
    const view = filter === 'drafts' || filter === 'shared' ? '?filter=' + filter : '';
    return href === pathname + view;
  }
  if (href === modelLabPath || href === '/workspace/library')
    return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href;
}
