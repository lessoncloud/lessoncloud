/** The weekly slot belongs to Monday UTC, even when it is Tuesday in India. */
export const defaultUtc = '02:30';
export const utcPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function mondaySlot(date: Date, utc: string) {
  if (!utcPattern.test(utc)) throw new Error('Enter a UTC time in HH:mm format.');
  const at = new Date(date);
  at.setUTCDate(at.getUTCDate() + (8 - at.getUTCDay()) % 7);
  at.setUTCHours(Number(utc.slice(0, 2)), Number(utc.slice(3)), 0, 0);
  return at;
}

export function nextMonday(now: Date, utc = defaultUtc) {
  const at = mondaySlot(now, utc);
  if (at <= now) at.setUTCDate(at.getUTCDate() + 7);
  return at;
}

export function inIndia(date: string | Date, includeDate = true) {
  const instant = new Date(date);
  const options = { timeZone: 'Asia/Kolkata' };
  const day = instant.toLocaleDateString('en-GB', includeDate
    ? { ...options, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
    : { ...options, weekday: 'long' });
  const clock = instant.toLocaleTimeString('en-US', { ...options, hour: 'numeric', minute: '2-digit', hour12: true });
  return day + ', ' + clock + ' IST';
}
