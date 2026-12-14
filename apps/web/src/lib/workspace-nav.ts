const agentPath = '/console/learn/agent';
const lessonBuilderHref = `${agentPath}?intent=lesson`;

export function isWorkspaceNavItemCurrent(pathname: string, search: string, href: string) {
  const query = new URLSearchParams(search);
  if (href === '/console/learn/studio')
    return pathname === href || /^\/console\/learn\/library\/[^/]+\/annotate$/.test(pathname);
  if (href === lessonBuilderHref)
    return pathname === agentPath && query.get('intent') === 'lesson';
  if (href === agentPath) return pathname === agentPath && query.get('intent') !== 'lesson';
  if (href === '/console/learn/library')
    return (pathname === href || pathname.startsWith(`${href}/`)) && !/\/annotate$/.test(pathname);
  return pathname === href;
}
