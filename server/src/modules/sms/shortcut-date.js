const EXPLICIT_TZ_PATTERN = /(Z|[+-]\d{2}:?\d{2}|\bGMT\b|\bUTC\b)$/i;
const ISO_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
const NUMERIC_DMY_PATTERN =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}),?\s*(?:(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?)?$/i;

function getDefaultOffsetMinutes() {
  const raw = process.env.SMS_DEFAULT_UTC_OFFSET || '+05:30';
  const match = String(raw).trim().match(/^([+-])(\d{1,2}):?(\d{2})$/);
  if (!match) return 330;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

/**
 * Parses the date Apple Shortcuts sends for "Date Created" (e.g. "30 Nov 2026 at 11:12 AM").
 * iOS formats dates as locale text with no timezone, so wall-clock values are interpreted in
 * SMS_DEFAULT_UTC_OFFSET (default +05:30, IST). ISO strings with an offset are respected as-is.
 * @param {string|null|undefined} value
 * @returns {Date|null} null when missing or unparseable
 */
export function parseShortcutDate(value) {
  if (value === null || value === undefined) return null;

  const text = String(value)
    .replace(/[  ]/g, ' ')
    .replace(/\s+at\s+/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;

  if (EXPLICIT_TZ_PATTERN.test(text)) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  let wallClockUtc;
  const dmy = text.match(NUMERIC_DMY_PATTERN);
  if (dmy) {
    const [, day, month, year, hour = '0', minute = '0', second = '0', meridiem] = dmy;
    let hours = Number(hour);
    if (meridiem) {
      hours %= 12;
      if (meridiem.toUpperCase() === 'PM') hours += 12;
    }
    wallClockUtc = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), hours, Number(minute), Number(second))
    );
  } else if (ISO_LOCAL_PATTERN.test(text)) {
    wallClockUtc = new Date(`${text}Z`);
  } else {
    wallClockUtc = new Date(`${text} UTC`);
  }

  if (Number.isNaN(wallClockUtc.getTime())) return null;
  return new Date(wallClockUtc.getTime() - getDefaultOffsetMinutes() * 60 * 1000);
}
