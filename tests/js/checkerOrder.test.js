import test from 'node:test';
import assert from 'node:assert/strict';
import { moveCategory, moveInList, orderCheckers } from '../../assets/js/lib/checkerOrder.js';

test('section reordering never moves Archived or Default from the top', () => {
  const cats = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const moved = moveCategory(cats, 'c', -1);
  assert.deepEqual(moved.map((c) => c.id), ['archived', 'default', 'a', 'c', 'b']);
  for (const id of ['archived', 'default', 'a']) {
    assert.deepEqual(moveCategory(moved, id, -1), moved);
  }
  assert.deepEqual(moveCategory(moved, 'archived', 1), moved);
  assert.deepEqual(moveCategory(moved, 'default', 1), moved);
  assert.deepEqual(moveCategory(moved, 'b', 1), moved);
  assert.deepEqual(cats.map((c) => c.id), ['a', 'b', 'c']);
});

test('checker ordering survives changed due status and appends new arrivals', () => {
  const sites = [
    { id: 'a', title: 'A', interval: { n: 1, unit: 'days' }, createdAt: 0 },
    { id: 'b', title: 'B' },
    { id: 'c', title: 'C' },
  ];
  assert.equal(orderCheckers(sites, null, {}, 200000000)[0].id, 'a');
  const arranged = moveInList(orderCheckers(sites, null, {}, 200000000), 'b', -1);
  const saved = JSON.parse(JSON.stringify(arranged.map((s) => s.id)));
  assert.deepEqual(saved, ['b', 'a', 'c']);
  const afterVisit = orderCheckers([...sites, { id: 'new', title: 'New' }], saved, { a: 200000000 }, 200000001);
  assert.deepEqual(afterVisit.map((s) => s.id), ['b', 'a', 'c', 'new']);
  assert.deepEqual(orderCheckers(sites.filter((s) => s.id !== 'a'), saved, {}, 200000001).map((s) => s.id), ['b', 'c']);
  assert.deepEqual(sites[0], { id: 'a', title: 'A', interval: { n: 1, unit: 'days' }, createdAt: 0 });
});

test('moves respect boundaries, ignore unknown items, and leave records untouched', () => {
  const sites = [{ id: 'a', logs: [{ at: 123 }] }, { id: 'b', note: 'Keep this' }];
  assert.deepEqual(moveInList(sites, 'a', -1), sites);
  assert.deepEqual(moveInList(sites, 'b', 1), sites);
  assert.deepEqual(moveInList(sites, 'missing', 1), sites);
  assert.deepEqual(moveInList(sites, 'a', 3), sites);
  assert.deepEqual(moveInList(sites, 'a', 1), [sites[1], sites[0]]);
  assert.deepEqual(orderCheckers(sites, ['gone', 'b', 'b'], {}, 0), [sites[1], sites[0]]);
});
