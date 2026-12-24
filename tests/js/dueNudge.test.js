import test from 'node:test';
import assert from 'node:assert/strict';
import { dueSince, calendarDaysBetween, lastReviewedAt, formatLastDone, dueNudge } from '../../assets/js/lib/flashcardReview.js';

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test('dueSince is the earliest due time of the due cards', () => {
  assert.equal(dueSince([{ due: 300 }, { due: 100 }, { due: 200 }]), 100);
  assert.equal(dueSince([{ due: 50 }, {}]), 0);
  assert.equal(dueSince([]), null);
  assert.equal(dueSince(null), null);
});

test('calendarDaysBetween counts local calendar days, not 24-hour periods', () => {
  assert.equal(calendarDaysBetween(at(2026, 12, 23, 1), at(2026, 12, 23, 23)), 0);
  assert.equal(calendarDaysBetween(at(2026, 12, 22, 23), at(2026, 12, 23, 1)), 1);
  assert.equal(calendarDaysBetween(at(2026, 12, 18, 9), at(2026, 12, 23, 18)), 5);
  assert.equal(calendarDaysBetween(at(2026, 12, 25), at(2026, 12, 23)), 0);
  assert.equal(calendarDaysBetween(null), null);
});

test('lastReviewedAt is the latest review, or null when never reviewed', () => {
  assert.equal(lastReviewedAt([{ lastReviewedAt: 5 }, { lastReviewedAt: 9 }, { lastReviewedAt: null }]), 9);
  assert.equal(lastReviewedAt([{ lastReviewedAt: null }, {}]), null);
  assert.equal(lastReviewedAt([]), null);
});

test('formatLastDone shows a date and time, adds the year for other years, or Never', () => {
  const now = at(2026, 12, 23);
  assert.equal(formatLastDone(null, now), 'Never');
  const same = formatLastDone(at(2026, 12, 21, 16, 10), now);
  assert.match(same, /21/);
  assert.match(same, /10/);
  assert.doesNotMatch(same, /2026/);
  assert.match(formatLastDone(at(2025, 12, 21, 16, 10), now), /2025/);
});

test('dueNudge: days since the oldest due card became due, plus last done', () => {
  const now = at(2026, 12, 23, 10);
  const due = [{ due: at(2026, 12, 20, 8), lastReviewedAt: at(2026, 12, 14) }, { due: at(2026, 12, 22, 8) }];
  const cards = [...due, { due: at(2026, 12, 30), lastReviewedAt: at(2026, 12, 21, 16, 10) }];
  const n = dueNudge(due, cards, now);
  assert.equal(n.days, 3);
  assert.equal(n.dayText, '3 days');
  assert.equal(n.lastReviewedAt, at(2026, 12, 21, 16, 10));
  assert.equal(n.text, '3 days since none were due · Last done: ' + n.lastText);
  assert.notEqual(n.lastText, 'Never');
});

test('dueNudge: 1 day is singular, same day is 0 days, never reviewed says Never', () => {
  const now = at(2026, 12, 23, 10);
  assert.equal(dueNudge([{ due: at(2026, 12, 22, 9), lastReviewedAt: null }], [{ lastReviewedAt: null }], now).dayText, '1 day');
  const fresh = dueNudge([{ due: at(2026, 12, 23, 9), lastReviewedAt: null }], [{ lastReviewedAt: null }], now);
  assert.equal(fresh.days, 0);
  assert.equal(fresh.text, '0 days since none were due · Last done: Never');
});

test('dueNudge is null when nothing is due', () => {
  assert.equal(dueNudge([], [{ lastReviewedAt: 1 }]), null);
});
