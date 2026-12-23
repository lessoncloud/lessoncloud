const chat = [
  'chat',
  'thread',
  'plan',
  'task',
  'attach',
  'sources',
  'asset',
  'model',
  'visualPreference',
];

export function lessonCreateMode(get: (key: string) => unknown) {
  if (get('manual') === '1') return 'manual';
  return chat.some((key) => get(key)) ? 'chat' : 'wizard';
}
