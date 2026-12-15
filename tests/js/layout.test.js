import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLayout, normalizeLayout, moveModule, toggleHidden, toggleWide, visibleItems, hiddenItems, reorderVisible } from '../../assets/js/lib/layout.js';

const mods = [{ id: 'a', defaultWide: true }, { id: 'b' }, { id: 'c' }];

test('default layout: all modules visible, in order', () => {
  assert.deepEqual(defaultLayout(mods), [
    { id: 'a', hidden: false, wide: true, expanded: false }, { id: 'b', hidden: false, wide: false, expanded: false }, { id: 'c', hidden: false, wide: false, expanded: false }]);
});
test('normalize: null saved -> default', () => {
  assert.deepEqual(normalizeLayout(null, mods), defaultLayout(mods));
});
test('normalize keeps saved order, drops unknown, appends new', () => {
  const saved = [{ id: 'c', hidden: true }, { id: 'zzz' }, { id: 'a', wide: false }];
  assert.deepEqual(normalizeLayout(saved, mods).map((x) => [x.id, x.hidden, x.wide]),
    [['c', true, false], ['a', false, false], ['b', false, false]]);
});

test('moveModule up/down and bounds', () => {
  const l = defaultLayout(mods);
  assert.deepEqual(moveModule(l, 'b', -1).map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(moveModule(l, 'b', 1).map((x) => x.id), ['a', 'c', 'b']);
  assert.deepEqual(moveModule(l, 'a', -1).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(moveModule(l, 'c', 1).map((x) => x.id), ['a', 'b', 'c']);
});
test('moveModule skips hidden neighbours', () => {
  const l = toggleHidden(defaultLayout(mods), 'b');
  assert.deepEqual(moveModule(l, 'c', -1).map((x) => x.id), ['c', 'a', 'b']);
});
test('toggleHidden / toggleWide do not mutate', () => {
  const l = defaultLayout(mods);
  const h1 = toggleHidden(l, 'a');
  assert.equal(l[0].hidden, false);
  assert.deepEqual(hiddenItems(h1).map((x) => x.id), ['a']);
  assert.deepEqual(visibleItems(h1).map((x) => x.id), ['b', 'c']);
  assert.equal(toggleWide(l, 'b')[1].wide, true);
});
test('reset = defaultLayout', () => {
  const messy = toggleWide(toggleHidden(moveModule(defaultLayout(mods), 'c', -1), 'a'), 'b');
  assert.notDeepEqual(messy, defaultLayout(mods));
  assert.deepEqual(normalizeLayout(defaultLayout(mods), mods), defaultLayout(mods));
});

test('reorderVisible applies a drag order and keeps hidden slots', () => {
  const l = [{ id: 'a' }, { id: 'b', hidden: true }, { id: 'c' }, { id: 'd' }].map((x) => ({ hidden: false, wide: false, ...x }));
  assert.deepEqual(reorderVisible(l, ['d', 'a', 'c']).map((x) => x.id), ['d', 'b', 'a', 'c']);
  assert.deepEqual(reorderVisible(l, ['c']).map((x) => x.id), ['c', 'b', 'a', 'd']);
  assert.deepEqual(reorderVisible(l, ['zz', 'b', 'd']).map((x) => x.id), ['d', 'b', 'a', 'c']);
  assert.equal(reorderVisible(l, ['d', 'a', 'c'])[1].hidden, true);
});

test('expanded flag: default false, preserved by normalize, toggled', async () => {
  const { toggleExpanded } = await import('../../assets/js/lib/layout.js');
  assert.equal(defaultLayout(mods).every((x) => x.expanded === false), true);
  const n = normalizeLayout([{ id: 'b', expanded: true }, { id: 'a' }], mods);
  assert.deepEqual(n.map((x) => [x.id, x.expanded]), [['b', true], ['a', false], ['c', false]]);
  assert.equal(toggleExpanded(n, 'a')[1].expanded, true);
  assert.equal(n[1].expanded, false);
});

test('normalize inserts a new module with insertAfter right after that module', () => {
  const four = [{ id: 'a' }, { id: 'b' }, { id: 'new', insertAfter: 'b' }, { id: 'c' }];
  assert.deepEqual(normalizeLayout([{ id: 'c' }, { id: 'b' }, { id: 'a' }], four).map((x) => x.id), ['c', 'b', 'new', 'a']);
  assert.deepEqual(normalizeLayout([{ id: 'c' }], four).map((x) => x.id), ['c', 'a', 'b', 'new']);
  // Already saved: keeps its saved position.
  assert.deepEqual(normalizeLayout([{ id: 'new' }, { id: 'c' }, { id: 'b' }, { id: 'a' }], four).map((x) => x.id), ['new', 'c', 'b', 'a']);
});
