export type AgentMode = 'plan' | 'act';
/** Only direct commands at the start of a user's turn can change execution authority. */
export function resolveAgentMode(message: string, current: AgentMode) {
  const text = message.trim();
  const prefix = /^(?:(?:please|hey|okay|ok|bro|first|let['’]s|(?:can|could|would)\s+you)[,\s]+)*/i;
  const direct = text.replace(prefix, '');
  const match = direct.match(
    /^(?:(?:switch|change|go|move)(?:\s+(?:me|us|over))?\s+(?:(?:to|into)\s+)?|(?:use|enter|enable)\s+|(?:work|start|proceed|continue)\s+in\s+)?(?:the\s+)?(plan(?:ning)?|act(?:ing)?|execution)\s+mode\b/i,
  );
  if (!match) return { mode: current, explicit: false, commandOnly: false, request: text };
  const rest = direct
    .slice(match[0].length)
    .replace(/^[\s,.:;!]+/, '')
    .replace(/^(?:and|then)\s+/i, '')
    .trim();
  // Bare "Plan mode" is a command; "Plan mode is useful" is discussion.
  if (/^(?:if|when|unless|after|once|until)\b/i.test(rest))
    return { mode: current, explicit: false, commandOnly: false, request: text };
  if (
    /^(?:plan(?:ning)?|act(?:ing)?|execution)\s+mode\b/i.test(direct) &&
    rest &&
    !/^[,:]/.test(direct.slice(match[0].length).trimStart()) &&
    !/^(?:please|now)[.!]*$/i.test(rest)
  )
    return { mode: current, explicit: false, commandOnly: false, request: text };
  return {
    mode: /^(?:plan|planning)$/i.test(match[1]!) ? ('plan' as const) : ('act' as const),
    explicit: true,
    request: rest,
    commandOnly:
      !rest || /^(?:please|now|for (?:this|our) (?:chat|conversation))[.!]*$/i.test(rest),
  };
}
