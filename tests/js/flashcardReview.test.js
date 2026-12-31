import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeReviewDisplay,
  removeCardFromQueue,
  currentTileBatch,
  startTileBatch,
  tileBatchComplete,
  allSessionTiles,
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

test('searchCards matches front or back, ignoring case; empty query matches nothing', async () => {
  const { searchCards, quizCards, searchReviewQueue, isQuizKind } = await import('../../assets/js/lib/flashcardReview.js');
  const cards = [
    { id: 'a', deckId: 'd1', front: 'Mac Dock autohide', back: 'CMD+OPT+D', due: 30 },
    { id: 'b', deckId: 'd2', front: 'Pharmacy', back: 'Preveon Specialty', due: 10 },
    { id: 'c', deckId: 'd1', front: 'Trash night', back: 'Monday dock', due: 20 },
  ];
  assert.deepEqual(searchCards(cards, 'dock').map((c) => c.id), ['a', 'c']);
  assert.deepEqual(searchCards(cards, 'PREVEON').map((c) => c.id), ['b']);
  assert.deepEqual(searchCards(cards, '  '), []);
  assert.deepEqual(searchCards(cards, 'missing'), []);
  assert.equal(isQuizKind('quiz'), true);
  assert.equal(isQuizKind('search-quiz'), true);
  assert.equal(isQuizKind('search-review'), false);
  assert.deepEqual(quizCards(cards, ['c', 'a'], () => 0).map((c) => c.id).sort(), ['a', 'c']);
  assert.deepEqual(searchReviewQueue(cards, ['a', 'c']).map((c) => c.id), ['c', 'a']);
});

test('deck queues and quiz scoring', async () => {
  const { deckDueQueue, shuffled, quizQueue, scoreQuiz } = await import('../../assets/js/lib/flashcardReview.js');
  const cards = [
    { id: 'a', deckId: 'd1', due: 30 }, { id: 'b', deckId: 'd2', due: 10 },
    { id: 'c', deckId: 'd1', due: 10 }, { id: 'd', deckId: 'd1', due: 20 },
  ];
  assert.deepEqual(deckDueQueue(cards, 'd1').map((c) => c.id), ['c', 'd', 'a']);
  const seq = [0.9, 0.1, 0.5];
  let i = 0;
  const rand = () => seq[i++ % seq.length];
  const s = shuffled([1, 2, 3, 4], rand);
  assert.deepEqual([...s].sort(), [1, 2, 3, 4]);
  assert.deepEqual(quizQueue(cards, 'd1', () => 0).map((c) => c.id).sort(), ['a', 'c', 'd']);
  assert.equal(quizQueue(cards, 'none').length, 0);
  let st = scoreQuiz(null, 'good');
  st = scoreQuiz(st, 'again');
  st = scoreQuiz(st, 'easy');
  assert.deepEqual(st, { got: 2, missed: 1 });
});

test('allSessionTiles: current batch first (graded tiles included), then the rest of the queue', () => {
  const c = (id) => ({ id });
  const batch = [c('a'), c('b'), c('c')];
  assert.deepEqual(allSessionTiles([c('b'), c('c'), c('d'), c('e')], batch).map((x) => x.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(allSessionTiles([c('x'), c('y')], null).map((x) => x.id), ['x', 'y']);
  assert.deepEqual(allSessionTiles(null, null), []);
});
