import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCard, review, dueCards, MIN_EASE } from '../../assets/js/lib/sm2.js';

const D = 86400000;
const t0 = Date.UTC(2026, 11, 7);

test('good answers: 1 day, 6 days, then interval x ease', () => {
  let c = newCard({}, t0);
  c = review(c, 'good', t0);
  assert.equal(c.reps, 1); assert.equal(c.interval, 1); assert.equal(c.due, t0 + D);
  c = review(c, 'good', t0 + D);
  assert.equal(c.interval, 6);
  c = review(c, 'good', t0 + 7 * D);
  assert.equal(c.interval, Math.round(6 * 2.5));
  assert.equal(c.ease, 2.5); // q=4 keeps ease
});
test('easy raises ease, hard lowers it', () => {
  assert.equal(review(newCard(), 'easy').ease, 2.6);
  assert.equal(review(newCard(), 'hard').ease, 2.36);
});
test('again resets reps, interval 1 day, counts lapse', () => {
  let c = newCard({}, t0);
  c = review(review(review(c, 'good', t0), 'good', t0), 'good', t0);
  c = review(c, 'again', t0);
  assert.equal(c.reps, 0); assert.equal(c.interval, 1); assert.equal(c.lapses, 1);
  assert.equal(c.due, t0 + D);
});
test('ease never drops below 1.3', () => {
  let c = newCard();
  for (let i = 0; i < 20; i++) c = review(c, 'again');
  assert.equal(c.ease, MIN_EASE);
});
test('invalid grade throws', () => {
  assert.throws(() => review(newCard(), 'meh'));
});
test('dueCards filters and sorts by due', () => {
  const cards = [{ id: 'a', due: t0 + D }, { id: 'b', due: t0 - D }, { id: 'c', due: t0 }];
  assert.deepEqual(dueCards(cards, t0).map((c) => c.id), ['b', 'c']);
});
