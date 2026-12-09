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

/** Session kinds: global weighted review, one deck's due cards, or a quiz over a whole deck. */
export const SESSION_KINDS = ['global', 'deck', 'quiz'];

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
