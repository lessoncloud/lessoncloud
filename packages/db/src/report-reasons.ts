/** Why someone can report public content. Pure, so the browser can use it. */
export const REPORT_REASONS = {
  unsafe: 'Unsafe or not suitable for students',
  wrong: 'Wrong or misleading',
  copyright: 'Uses someone’s work without permission',
  privacy: 'Shows someone’s personal information',
  spam: 'Spam or advertising',
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
/** These can't be judged without knowing whose work or information it is. */
export const NEEDS_DETAILS: readonly ReportReason[] = ['copyright', 'privacy', 'other'];
