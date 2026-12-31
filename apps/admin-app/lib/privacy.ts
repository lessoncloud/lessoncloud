/** Kinds of request the privacy policy offers people. */
export const PRIVACY_KINDS = {
  erasure: 'Close the account',
  access: 'See their data',
  correction: 'Correct their data',
  consent: 'Withdraw consent',
  nomination: 'Nominate someone',
  complaint: 'Complaint',
} as const;
export type PrivacyKind = keyof typeof PRIVACY_KINDS;
