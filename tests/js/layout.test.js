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
