import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultLayout, normalizeLayout, moveModule, toggleHidden, toggleWide, visibleItems, hiddenItems } from '../../assets/js/lib/layout.js';

const mods = [{ id: 'a', defaultWide: true }, { id: 'b' }, { id: 'c' }];

test('default layout: all modules visible, in order', () => {
  assert.deepEqual(defaultLayout(mods), [
    { id: 'a', hidden: false, wide: true }, { id: 'b', hidden: false, wide: false }, { id: 'c', hidden: false, wide: false }]);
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
