/** The New Year wish opens the landing page until the end of 15 January 2027 in India, then goes by itself. */
export const NEW_YEAR_ENDS = Date.parse('2027-01-16T00:00:00+05:30');

export const isNewYear = (now: number) => now < NEW_YEAR_ENDS;
