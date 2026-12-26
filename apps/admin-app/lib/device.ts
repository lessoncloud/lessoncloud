/** "Chrome on Windows" from a user-agent string. A label for people, never used for a decision. */
export function device(agent: string | null): string {
  if (!agent) return 'Unknown device';
  const browser = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']].find(([key]) => agent.includes(key!))?.[1];
  const system = [['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Android', 'Android'], ['Windows', 'Windows'], ['Mac OS', 'Mac'], ['Linux', 'Linux']].find(([key]) => agent.includes(key!))?.[1];
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? 'Unknown device');
}
