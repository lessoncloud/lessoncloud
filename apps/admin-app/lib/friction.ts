export function frictionSignals(values: Record<string, number>) {
  return ([
    ['signup', 'Failed signup submissions', 3],
    ['pdf', 'Accounts with failed or empty PDFs', 2],
    ['build', 'Accounts with failed lesson builds', 2],
    ['grade', 'Teachers asked for a grade with files attached', 3],
    ['unfinished', 'Teachers with a request and no saved lesson within 24 hours', 3],
  ] as const).map(([key, label, threshold]) => {
    const total = values[key] ?? 0;
    return { label, total, threshold, flagged: total >= threshold };
  });
}
