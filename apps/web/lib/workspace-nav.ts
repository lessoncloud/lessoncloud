export const createLessonPath = '/console/learn/create';

export function isWorkspaceNavItemCurrent(pathname: string, _search: string, href: string) {
  if (href === '/console/learn/studio/create')
    return pathname === href || pathname === '/console/learn/studio' || /^\/console\/learn\/library\/[^/]+\/annotate$/.test(pathname);
  if (href === '/console/learn/library')
    return (pathname === href || pathname.startsWith(`${href}/`)) && !/\/annotate$/.test(pathname);
  return pathname === href;
}
