import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConnections, addConnection, removeConnection, hasConnection, routeConnection } from '../../assets/js/lib/connections.js';

test('normalize: drops self-links, bad entries and duplicates in either order; stores pairs sorted', () => {
  const out = normalizeConnections([{ a: 'b', b: 'a' }, { a: 'a', b: 'b' }, { a: 'x', b: 'x' }, null, { a: 1, b: 'c' }, { a: 'c', b: 'd' }]);
  assert.deepEqual(out, [{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }]);
  assert.deepEqual(normalizeConnections('nope'), []);
});
test('normalize: drops pairs naming unknown modules', () => {
  assert.deepEqual(normalizeConnections([{ a: 'a', b: 'gone' }, { a: 'a', b: 'b' }], ['a', 'b']), [{ a: 'a', b: 'b' }]);
});
test('add / remove / has', () => {
  let l = addConnection([], 'notes', 'adhd');
  assert.deepEqual(l, [{ a: 'adhd', b: 'notes' }]);
  l = addConnection(l, 'adhd', 'notes');
  assert.equal(l.length, 1);
  assert.equal(addConnection(l, 'a', 'a').length, 1);
  assert.equal(hasConnection(l, 'notes', 'adhd'), true);
  assert.equal(hasConnection(l, 'notes', 'links'), false);
  assert.deepEqual(removeConnection(l, 'adhd', 'notes'), []);
});

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

test('route: same row -> horizontal line between facing sides at the middle of the vertical overlap', () => {
  const r = routeConnection(rect(0, 0, 300, 200), rect(320, 40, 300, 300));
  assert.equal(r.kind, 'horizontal');
  assert.deepEqual(r.points, [{ x: 300, y: 120 }, { x: 320, y: 120 }]);
  assert.deepEqual(r.mid, { x: 310, y: 120 });
});
test('route: stacked with horizontal overlap -> straight vertical line', () => {
  const r = routeConnection(rect(0, 300, 300, 150), rect(0, 0, 300, 280));
  assert.equal(r.kind, 'vertical');
  assert.deepEqual(r.points, [{ x: 150, y: 280 }, { x: 150, y: 300 }]);
});
test('route: offset -> elbow from upper bottom center to lower top center', () => {
  const r = routeConnection(rect(0, 0, 300, 200), rect(320, 260, 300, 200));
  assert.equal(r.kind, 'elbow');
  assert.deepEqual(r.points, [{ x: 150, y: 200 }, { x: 150, y: 230 }, { x: 470, y: 230 }, { x: 470, y: 260 }]);
  // Halfway along the elbow: 30 down + 320 across + 30 down = 380; half is 190 -> 160 across.
  assert.deepEqual(r.mid, { x: 310, y: 230 });
});
