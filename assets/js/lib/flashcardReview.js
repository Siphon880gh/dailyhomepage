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
