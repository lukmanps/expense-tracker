import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShortcutDate } from '../src/modules/sms/shortcut-date.js';

test('Apple Shortcuts "Date Created" text is parsed as IST wall-clock time', () => {
  const expected = '2026-11-30T05:42:00.000Z'; // 11:12 AM IST
  assert.equal(parseShortcutDate('30 Nov 2026 at 11:12 AM').toISOString(), expected);
  assert.equal(parseShortcutDate('Nov 30, 2026 at 11:12 AM').toISOString(), expected);
  assert.equal(parseShortcutDate('Monday, 30 November 2026 at 11:12 AM').toISOString(), expected);
  assert.equal(parseShortcutDate('30/11/2026, 11:12 AM').toISOString(), expected);
  assert.equal(parseShortcutDate('2026-11-30T11:12:00').toISOString(), expected);
});

test('Explicit timezones are respected and bad input returns null', () => {
  assert.equal(parseShortcutDate('2026-11-30T11:12:00+05:30').toISOString(), '2026-11-30T05:42:00.000Z');
  assert.equal(parseShortcutDate('2026-11-30T05:42:00Z').toISOString(), '2026-11-30T05:42:00.000Z');
  assert.equal(parseShortcutDate('not a date'), null);
  assert.equal(parseShortcutDate(''), null);
  assert.equal(parseShortcutDate(null), null);
});

test('SMS_DEFAULT_UTC_OFFSET overrides the default IST offset', () => {
  const previous = process.env.SMS_DEFAULT_UTC_OFFSET;
  process.env.SMS_DEFAULT_UTC_OFFSET = '+00:00';
  try {
    assert.equal(parseShortcutDate('30 Nov 2026 at 11:12 AM').toISOString(), '2026-11-30T11:12:00.000Z');
  } finally {
    if (previous === undefined) delete process.env.SMS_DEFAULT_UTC_OFFSET;
    else process.env.SMS_DEFAULT_UTC_OFFSET = previous;
  }
});
