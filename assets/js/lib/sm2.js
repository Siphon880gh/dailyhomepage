// SM-2 spaced repetition (SuperMemo 2).
import { DAY_MS } from './util.js';

export const GRADES = { again: 1, hard: 3, good: 4, easy: 5 };
export const MIN_EASE = 1.3;

export function newCard(fields = {}, now = Date.now()) {
  return { reps: 0, interval: 0, ease: 2.5, due: now, lapses: 0, lastReviewedAt: null, ...fields };
}

export function review(card, grade, now = Date.now()) {
  const q = typeof grade === 'number' ? grade : GRADES[grade];
  if (!(q >= 0 && q <= 5)) throw new Error('invalid grade: ' + grade);
  const ease0 = card.ease || 2.5;
  let { reps = 0, interval = 0, lapses = 0 } = card;
  if (q < 3) {
    reps = 0;
    interval = 1;
    lapses += 1;
  } else {
    reps += 1;
    interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.round(interval * ease0);
  }
  const ease = Math.max(MIN_EASE, Math.round((ease0 + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)) * 1000) / 1000);
  return { ...card, reps, interval, ease, lapses, due: now + interval * DAY_MS, lastReviewedAt: now };
}

export function dueCards(cards, now = Date.now()) {
  return cards.filter((c) => (c.due ?? 0) <= now).sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
}
