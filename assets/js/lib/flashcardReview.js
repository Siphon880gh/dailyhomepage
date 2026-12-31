// Global review session helpers (display modes, tile batches).

export const REVIEW_DISPLAY_MODES = ['single', 'tiles'];

export function normalizeReviewDisplay(value) {
  return value === 'tiles' ? 'tiles' : 'single';
}

export function displayModeLabel(mode) {
  return mode === 'tiles' ? '3 at a time — tiles' : '1 by 1 in the card';
}

export function removeCardFromQueue(queue, cardId) {
  return queue.filter((c) => c.id !== cardId);
}

/** First up-to-three cards still in the current batch window. */
export function currentTileBatch(queue, batchIds) {
  if (!batchIds?.length) return queue.slice(0, 3);
  const byId = new Map(queue.map((c) => [c.id, c]));
  const batch = batchIds.map((id) => byId.get(id)).filter(Boolean);
  return batch.length ? batch : queue.slice(0, 3);
}

export function startTileBatch(queue) {
  return queue.slice(0, 3).map((c) => c.id);
}

export function tileBatchComplete(batchIds, savedIds) {
  if (!batchIds?.length) return false;
  return batchIds.every((id) => savedIds[id]);
}
/** Tile mode shows one face at a time; chevrons step front → back → rate. */
export const TILE_FACES = ['front', 'back', 'rate'];

export function stepTileFace(face, dir) {
  const i = Number.isInteger(face) ? face : 0;
  return Math.max(0, Math.min(TILE_FACES.length - 1, i + dir));
}

/** Session kinds: global weighted review, one deck's due cards, a quiz over a whole deck,
 * or a quiz / review over cards that matched a front-or-back search. */
export const SESSION_KINDS = ['global', 'deck', 'quiz', 'search-quiz', 'search-review'];

export function isQuizKind(kind) {
  return kind === 'quiz' || kind === 'search-quiz';
}

/** Cards whose front or back contains the query (case-insensitive). Empty query matches nothing. */
export function searchCards(cards, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  return (cards || []).filter((c) =>
    String(c.front ?? '').toLowerCase().includes(q) || String(c.back ?? '').toLowerCase().includes(q));
}

export function cardsByIds(cards, ids) {
  const want = new Set(ids || []);
  return (cards || []).filter((c) => want.has(c.id));
}

/** Matching cards for a search quiz, shuffled. Quizzes don't touch scheduling. */
export function quizCards(cards, ids, rand = Math.random) {
  return shuffled(cardsByIds(cards, ids), rand);
}

/** Matching cards for a search review, most overdue first. Includes cards that are not due yet. */
export function searchReviewQueue(cards, ids) {
  return cardsByIds(cards, ids).sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
}

/** One deck's due cards, most overdue first. */
export function deckDueQueue(dueList, deckId) {
  return dueList.filter((c) => c.deckId === deckId).sort((a, b) => (a.due ?? 0) - (b.due ?? 0));
}

/** Fisher–Yates copy; `rand` is injectable for tests. */
export function shuffled(list, rand = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every card in a deck, shuffled. Quizzes don't touch scheduling. */
export function quizQueue(cards, deckId, rand = Math.random) {
  return shuffled(cards.filter((c) => c.deckId === deckId), rand);
}

/** Quiz grading: "again" is a miss, anything else counts as known. */
export function scoreQuiz(stats, grade) {
  const s = stats || { got: 0, missed: 0 };
  return grade === 'again' ? { ...s, missed: s.missed + 1 } : { ...s, got: s.got + 1 };
}

// Every tile of a tile-mode session, in session order: the current batch of 3 (including tiles already
// graded in it) followed by the cards still waiting in the queue. Used by the "Open all" modal.
export function allSessionTiles(queue, batchCards) {
  const batch = Array.isArray(batchCards) ? batchCards : [];
  const inBatch = new Set(batch.map((c) => c.id));
  return [...batch, ...(Array.isArray(queue) ? queue : []).filter((c) => !inBatch.has(c.id))];
}

// Due nudge: how long cards have been waiting, and when a review was last done.
// "Due since" is the earliest due time among the cards that are due now. It comes from each card's
// existing `due`, so it works for cards saved before this feature (new cards are due when created).
export function dueSince(dueList) {
  let min = Infinity;
  for (const c of dueList || []) {
    const d = c.due ?? 0;
    if (Number.isFinite(d) && d < min) min = d;
  }
  return Number.isFinite(min) ? min : null;
}

// Whole local calendar days from `sinceMs` to `now` (due yesterday evening, seen this morning = 1 day).
export function calendarDaysBetween(sinceMs, now = Date.now()) {
  if (sinceMs == null || !Number.isFinite(sinceMs)) return null;
  const a = new Date(sinceMs);
  const b = new Date(now);
  const start = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const end = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((end - start) / 86400000));
}

/** Latest review time across the given cards, or null if none was ever reviewed. */
export function lastReviewedAt(cards) {
  let max = null;
  for (const c of cards || []) {
    const t = c.lastReviewedAt;
    if (typeof t === 'number' && Number.isFinite(t) && (max === null || t > max)) max = t;
  }
  return max;
}

/** "Dec 21, 4:10 PM" (adds the year when it isn't the current one), or "Never". */
export function formatLastDone(ms, now = Date.now()) {
  if (ms == null || !Number.isFinite(ms)) return 'Never';
  const d = new Date(ms);
  const opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = 'numeric';
  return d.toLocaleString(undefined, opts);
}

/**
 * Nudge for when cards are due, or null when none are.
 * dueList: the cards counted by the "# due" badge. cards: the cards whose last review counts.
 */
export function dueNudge(dueList, cards, now = Date.now()) {
  if (!dueList?.length) return null;
  const since = dueSince(dueList);
  const days = calendarDaysBetween(since, now) ?? 0;
  const last = lastReviewedAt(cards);
  const dayText = days + (days === 1 ? ' day' : ' days');
  const lastText = formatLastDone(last, now);
  return {
    since,
    days,
    lastReviewedAt: last,
    dayText,
    lastText,
    text: dayText + ' since none were due · Last done: ' + lastText,
  };
}
