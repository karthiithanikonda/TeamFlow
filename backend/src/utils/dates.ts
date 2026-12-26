export const DAY_MS = 86_400_000;

/** Midnight UTC of a day. Due dates are stored as plain dates, so every comparison uses whole days. */
export const startOfDay = (date = new Date()) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** Whole days from today to the given date: 0 is today, negative is in the past. */
export const daysUntil = (date: Date, now = new Date()) =>
  Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY_MS);

/** Monday to Friday days from `from` to `to`, both included. */
export function workingDaysBetween(from: Date, to: Date) {
  let count = 0;
  for (let day = startOfDay(from); day <= startOfDay(to); day = addDays(day, 1)) {
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
