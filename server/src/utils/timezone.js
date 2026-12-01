// Calendar math in the app's timezone. The server may run in UTC (Render), but "today", "this month"
// and day buckets must follow the users' wall clock, otherwise a 00:30 IST expense lands on the previous day.

export const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * Wall-clock parts of an instant in the app timezone. `month` is 1-12, `weekday` is 0 (Sun) - 6.
 */
export function zonedParts(date = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    year,
    month,
    day,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
}

function offsetMs(date) {
  const p = zonedParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the app timezone's wall clock shows the given time.
 * `month0` is 0-based and, like Date.UTC, overflowing values roll over (day 0 = last day of previous month).
 */
export function zonedTime(year, month0, day = 1, hour = 0, minute = 0, second = 0, ms = 0) {
  const guess = Date.UTC(year, month0, day, hour, minute, second, ms);
  const first = offsetMs(new Date(guess));
  let t = guess - first;
  const second2 = offsetMs(new Date(t));
  if (second2 !== first) t = guess - second2; // DST edge in zones that have it
  return new Date(t);
}

export function startOfDay(year, month0, day) {
  return zonedTime(year, month0, day);
}

export function endOfDay(year, month0, day) {
  return new Date(zonedTime(year, month0, day + 1).getTime() - 1);
}

export function startOfMonth(year, month0) {
  return zonedTime(year, month0, 1);
}

export function endOfMonth(year, month0) {
  return new Date(zonedTime(year, month0 + 1, 1).getTime() - 1);
}

export function daysInMonth(year, month0) {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

const pad = (n) => String(n).padStart(2, '0');

/** "YYYY-MM-DD" of an instant in the app timezone. */
export function dayKey(date) {
  const p = zonedParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "YYYY-MM" of an instant in the app timezone. */
export function monthKey(date) {
  const p = zonedParts(date);
  return `${p.year}-${pad(p.month)}`;
}

/**
 * Parses a range bound from the API. A bare "YYYY-MM-DD" means the whole day in the app timezone;
 * anything else (an ISO instant) is taken as-is.
 */
export function parseRangeBound(value, isEnd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    return isEnd ? endOfDay(y, mo, d) : startOfDay(y, mo, d);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function monthLabel(year, month0, long = true) {
  return `${(long ? MONTHS_LONG : MONTHS_SHORT)[month0]} ${year}`;
}

export { MONTHS_SHORT, WEEKDAYS_SHORT };
