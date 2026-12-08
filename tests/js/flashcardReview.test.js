import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeReviewDisplay,
  removeCardFromQueue,
  currentTileBatch,
  startTileBatch,
  tileBatchComplete,
} from '../../assets/js/lib/flashcardReview.js';

test('normalizeReviewDisplay', () => {
  assert.equal(normalizeReviewDisplay('tiles'), 'tiles');
  assert.equal(normalizeReviewDisplay('single'), 'single');
  assert.equal(normalizeReviewDisplay(null), 'single');
  assert.equal(normalizeReviewDisplay('nope'), 'single');
});

test('removeCardFromQueue removes one id without reordering others', () => {
  const q = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(removeCardFromQueue(q, 'b'), [{ id: 'a' }, { id: 'c' }]);
});

test('tile batch helpers', () => {
  const q = [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }];
  const batch = startTileBatch(q);
  assert.deepEqual(batch, ['1', '2', '3']);
  assert.deepEqual(currentTileBatch(q, batch).map((c) => c.id), ['1', '2', '3']);
  const afterMid = removeCardFromQueue(q, '2');
  assert.deepEqual(currentTileBatch(afterMid, batch).map((c) => c.id), ['1', '3']);
  const saved = { 1: true, 2: true, 3: true };
  assert.equal(tileBatchComplete(batch, saved), true);
  assert.equal(tileBatchComplete(['1', '2'], { 1: true }), false);
});

test('final partial batch', () => {
  const q = [{ id: '9' }];
  const batch = startTileBatch(q);
  assert.deepEqual(batch, ['9']);
  assert.equal(tileBatchComplete(batch, { 9: true }), true);
});
test('stepTileFace clamps between front and rate', async () => {
  const { stepTileFace, TILE_FACES } = await import('../../assets/js/lib/flashcardReview.js');
  assert.deepEqual(TILE_FACES, ['front', 'back', 'rate']);
  assert.equal(stepTileFace(0, 1), 1);
  assert.equal(stepTileFace(1, 1), 2);
  assert.equal(stepTileFace(2, 1), 2);
  assert.equal(stepTileFace(0, -1), 0);
  assert.equal(stepTileFace(2, -1), 1);
  assert.equal(stepTileFace(undefined, 1), 1);
});
