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

test('routeAround: adjacent cards keep the straight line', async () => {
  const { routeAround } = await import('../../assets/js/lib/connections.js');
  const a = { id: 'a', ...rect(0, 0, 300, 200) }; const b = { id: 'b', ...rect(320, 0, 300, 200) };
  const r = routeAround(a, b, [a, b]);
  assert.equal(r.kind, 'horizontal');
  assert.equal(r.points.length, 2);
});

test('routeAround: Stocks-News case in a 4-column layout never crosses another card', async () => {
  const { routeAround, pathHitsRect } = await import('../../assets/js/lib/connections.js');
  // Weather (2 wide) | News (2 wide) on top; below: Stocks, Status Trackers, Learning, Flashcards.
  const cards = [
    { id: 'weather', ...rect(0, 0, 618, 260) }, { id: 'news', ...rect(636, 0, 618, 420) },
    { id: 'stocks', ...rect(0, 278, 300, 300) }, { id: 'sites', ...rect(318, 278, 300, 520) },
    { id: 'learning', ...rect(636, 438, 300, 400) }, { id: 'flashcards', ...rect(954, 438, 300, 380) },
  ];
  const by = (id) => cards.find((c) => c.id === id);
  for (const [x, y] of [['stocks', 'news'], ['weather', 'news'], ['stocks', 'flashcards'], ['sites', 'news'], ['weather', 'learning']]) {
    const A = by(x); const B = by(y);
    const r = routeAround(A, B, cards);
    for (const c of cards) if (c !== A && c !== B) assert.equal(pathHitsRect(r.points, c), false, x + '-' + y + ' crosses ' + c.id + ': ' + JSON.stringify(r.points));
    for (let i = 1; i < r.points.length; i++) assert.ok(r.points[i].x === r.points[i - 1].x || r.points[i].y === r.points[i - 1].y, 'not orthogonal');
    // Endpoints sit on the border of their cards.
    const onBorder = (p, c) => p.x >= c.left - 0.1 && p.x <= c.right + 0.1 && p.y >= c.top - 0.1 && p.y <= c.bottom + 0.1
      && (Math.abs(p.x - c.left) < 0.1 || Math.abs(p.x - c.right) < 0.1 || Math.abs(p.y - c.top) < 0.1 || Math.abs(p.y - c.bottom) < 0.1);
    assert.ok(onBorder(r.points[0], A), x + ' start not on border');
    assert.ok(onBorder(r.points[r.points.length - 1], B), y + ' end not on border');
  }
});

test('colors: saved { a, b } pairs stay valid and use the default color; unknown colors fall back', async () => {
  const { normalizeConnections, colorOf, DEFAULT_LINE_COLOR } = await import('../../assets/js/lib/connections.js');
  const out = normalizeConnections([{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f', color: 'neon' }, { a: 'g', b: 'h', color: 'pine' }]);
  assert.deepEqual(out, [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f' }, { a: 'g', b: 'h' }]);
  assert.equal(DEFAULT_LINE_COLOR, 'pine');
  assert.equal(colorOf(out[0]), 'pine');
  assert.equal(colorOf(out[1]), 'blue');
});
test('colors: setConnectionColor changes one pair only and keeps it through add/remove', async () => {
  const { normalizeConnections, setConnectionColor, addConnection, removeConnection } = await import('../../assets/js/lib/connections.js');
  let l = normalizeConnections([{ a: 'a', b: 'b' }, { a: 'c', b: 'd' }]);
  l = setConnectionColor(l, 'b', 'a', 'rose');
  assert.deepEqual(l, [{ a: 'a', b: 'b', color: 'rose' }, { a: 'c', b: 'd' }]);
  l = addConnection(l, 'e', 'f');
  l = removeConnection(l, 'c', 'd');
  assert.deepEqual(l, [{ a: 'a', b: 'b', color: 'rose' }, { a: 'e', b: 'f' }]);
  assert.deepEqual(setConnectionColor(l, 'a', 'b', 'pine'), [{ a: 'a', b: 'b' }, { a: 'e', b: 'f' }]);
  assert.deepEqual(setConnectionColor(l, 'a', 'b', 'bogus'), [{ a: 'a', b: 'b' }, { a: 'e', b: 'f' }]);
});
test('legend: normalize and rename by color', async () => {
  const { normalizeLegend, setLegendName } = await import('../../assets/js/lib/connections.js');
  assert.deepEqual(normalizeLegend(null), {});
  assert.deepEqual(normalizeLegend(['x']), {});
  assert.deepEqual(normalizeLegend({ blue: '  Work  ', neon: 'x', rose: 5, teal: '   ' }), { blue: 'Work' });
  let g = setLegendName({}, 'amber', 'Errands');
  assert.deepEqual(g, { amber: 'Errands' });
  g = setLegendName(g, 'amber', '');
  assert.deepEqual(g, {});
  assert.deepEqual(setLegendName({ blue: 'Work' }, 'nope', 'x'), { blue: 'Work' });
});
test('legend: a name follows its color, and does not replace a name already there', async () => {
  const { moveLegendName } = await import('../../assets/js/lib/connections.js');
  assert.deepEqual(moveLegendName({ rose: 'Family', blue: 'Work' }, 'rose', 'amber'), { blue: 'Work', amber: 'Family' });
  assert.deepEqual(moveLegendName({ rose: 'Family', blue: 'Work' }, 'rose', 'blue'), { blue: 'Work' });
  assert.deepEqual(moveLegendName({ rose: 'Family' }, 'rose', 'rose'), { rose: 'Family' });
  assert.deepEqual(moveLegendName({ rose: 'Family' }, 'nope', 'blue'), { rose: 'Family' });
  assert.deepEqual(moveLegendName({}, 'pine', 'blue'), {});
});
test('recolorConnections: paints the named pairs and leaves the rest', async () => {
  const { recolorConnections } = await import('../../assets/js/lib/connections.js');
  const list = [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f', color: 'blue' }];
  assert.deepEqual(recolorConnections(list, [{ a: 'd', b: 'c' }, { a: 'e', b: 'f' }], 'rose'), [
    { a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'rose' }, { a: 'e', b: 'f', color: 'rose' },
  ]);
  assert.deepEqual(recolorConnections(list, [{ a: 'a', b: 'b' }], 'pine'), [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f', color: 'blue' }]);
  assert.deepEqual(recolorConnections(list, [{ a: 'a', b: 'b' }], 'nope'), [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f', color: 'blue' }]);
  assert.deepEqual(recolorConnections(list, [{ a: 'missing', b: 'nope' }], 'amber'), [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }, { a: 'e', b: 'f', color: 'blue' }]);
});
test('shownConnections: one pair, or every pair when the solo pair is absent', async () => {
  const { shownConnections } = await import('../../assets/js/lib/connections.js');
  const list = [{ a: 'a', b: 'b' }, { a: 'c', b: 'd', color: 'blue' }];
  assert.deepEqual(shownConnections(list), list);
  assert.deepEqual(shownConnections(list, 'd', 'c'), [list[1]]);
  assert.deepEqual(shownConnections(list, 'missing', 'nope'), list);
  assert.deepEqual(shownConnections(list, 'a', 'a'), list);
  assert.deepEqual(shownConnections(null, 'a', 'b'), []);
});
test('stepShownIndex: arrows walk the legend chains, wrap, and from every line enter at the matching end', async () => {
  const { stepShownIndex } = await import('../../assets/js/lib/connections.js');
  assert.equal(stepShownIndex(3, -1, 1), 0);
  assert.equal(stepShownIndex(3, -1, -1), 2);
  assert.equal(stepShownIndex(3, 1, 1), 2);
  assert.equal(stepShownIndex(3, 0, -1), 2);
  assert.equal(stepShownIndex(3, 2, 1), 0);
  assert.equal(stepShownIndex(3, 7, 1), 0);
  assert.equal(stepShownIndex(1, 0, 1), 0);
  assert.equal(stepShownIndex(3, 0, 0), -1);
  assert.equal(stepShownIndex(0, -1, 1), -1);
  assert.equal(stepShownIndex(null, null, -1), -1);
});
test('connectionChains: groups linked cards across colors, in screen order, ends first for a single line', async () => {
  const { connectionChains, normalizeConnections } = await import('../../assets/js/lib/connections.js');
  const conns = normalizeConnections([
    { a: 'news', b: 'weather', color: 'violet' }, { a: 'links', b: 'sites' }, { a: 'links', b: 'notes', color: 'violet' },
    { a: 'flashcards', b: 'learning' }, { a: 'habits', b: 'learning', color: 'amber' }, { a: 'calendar', b: 'weather' }, { a: 'news', b: 'stocks' },
  ]);
  const order = ['weather', 'news', 'notes', 'links', 'sites', 'calendar', 'stocks', 'learning', 'habits', 'flashcards'];
  const chains = connectionChains(conns, order);
  assert.deepEqual(chains.map((c) => c.ids), [
    ['calendar', 'weather', 'news', 'stocks'],
    ['notes', 'links', 'sites'],
    ['habits', 'learning', 'flashcards'],
  ]);
  assert.deepEqual(chains.map((c) => c.path), [true, true, true]);
  assert.deepEqual(chains[0].connections.map((c) => c.a + '|' + c.b).sort(), ['calendar|weather', 'news|stocks', 'news|weather']);
  assert.equal(chains.reduce((n, c) => n + c.connections.length, 0), conns.length);
});
test('connectionChains: branches and loops are not a single line; no order falls back to ids', async () => {
  const { connectionChains } = await import('../../assets/js/lib/connections.js');
  const star = connectionChains([{ a: 'b', b: 'hub' }, { a: 'a', b: 'hub' }, { a: 'c', b: 'hub' }]);
  assert.equal(star.length, 1);
  assert.equal(star[0].path, false);
  assert.deepEqual(star[0].ids, ['a', 'hub', 'b', 'c']);
  const loop = connectionChains([{ a: 'a', b: 'b' }, { a: 'b', b: 'c' }, { a: 'a', b: 'c' }]);
  assert.equal(loop[0].path, false);
  assert.deepEqual(loop[0].ids.slice().sort(), ['a', 'b', 'c']);
  assert.deepEqual(connectionChains(null), []);
  assert.deepEqual(connectionChains([{ a: 'x', b: 'x' }, null]), []);
});
test('legend: only colors in use, in palette order, with their names', async () => {
  const { legendColorsInUse, normalizeConnections } = await import('../../assets/js/lib/connections.js');
  const conns = normalizeConnections([{ a: 'a', b: 'b', color: 'rose' }, { a: 'c', b: 'd' }, { a: 'e', b: 'f', color: 'blue' }, { a: 'g', b: 'h', color: 'rose' }]);
  assert.deepEqual(legendColorsInUse(conns, { rose: 'Family', amber: 'Unused', blue: '' }), [
    { id: 'pine', name: '' }, { id: 'blue', name: '' }, { id: 'rose', name: 'Family' },
  ]);
  assert.deepEqual(legendColorsInUse([], { rose: 'Family' }), []);
});

test('solo groups: normalize drops bad, unknown, duplicate and connected entries', async () => {
  const { normalizeSoloGroups } = await import('../../assets/js/lib/connections.js');
  assert.deepEqual(normalizeSoloGroups([{ id: 'notes' }, { id: 'notes', color: 'blue' }, null, { id: 3 }, 'x', { id: 'gone' }, { id: 'links', color: 'rose' }], ['notes', 'links']),
    [{ id: 'notes' }, { id: 'links', color: 'rose' }]);
  assert.deepEqual(normalizeSoloGroups([{ id: 'notes' }, { id: 'links' }], null, [{ a: 'links', b: 'sites' }]), [{ id: 'notes' }]);
  assert.deepEqual(normalizeSoloGroups([{ id: 'notes', color: 'pine' }, { id: 'a', color: 'neon' }]), [{ id: 'notes' }, { id: 'a' }]);
  assert.deepEqual(normalizeSoloGroups('nope'), []);
});
test('solo groups: add, remove, recolor, and a connected card cannot become one', async () => {
  const { addSoloGroup, removeSoloGroup, setSoloGroupColor, isSoloGroup, isStandalone, DEFAULT_LINE_COLOR } = await import('../../assets/js/lib/connections.js');
  const conns = [{ a: 'links', b: 'sites' }];
  assert.equal(isStandalone(conns, 'notes'), true);
  assert.equal(isStandalone(conns, 'sites'), false);
  let g = addSoloGroup([], 'notes', conns);
  assert.deepEqual(g, [{ id: 'notes' }]);
  assert.equal(DEFAULT_LINE_COLOR, 'pine');
  assert.deepEqual(addSoloGroup(g, 'sites', conns), [{ id: 'notes' }]);
  g = addSoloGroup(g, 'weather', conns, 'blue');
  assert.deepEqual(g, [{ id: 'notes' }, { id: 'weather', color: 'blue' }]);
  assert.equal(isSoloGroup(g, 'weather'), true);
  assert.equal(isSoloGroup(g, 'links'), false);
  g = setSoloGroupColor(g, 'notes', 'rose');
  assert.deepEqual(g, [{ id: 'notes', color: 'rose' }, { id: 'weather', color: 'blue' }]);
  assert.deepEqual(setSoloGroupColor(g, 'notes', 'pine'), [{ id: 'notes' }, { id: 'weather', color: 'blue' }]);
  assert.deepEqual(setSoloGroupColor(g, 'notes', 'bogus'), g);
  assert.deepEqual(removeSoloGroup(g, 'notes'), [{ id: 'weather', color: 'blue' }]);
});
test('solo groups: survive a JSON save/load round trip', async () => {
  const { addSoloGroup, normalizeSoloGroups } = await import('../../assets/js/lib/connections.js');
  const g = addSoloGroup(addSoloGroup([], 'notes'), 'calendar', [], 'teal');
  const loaded = normalizeSoloGroups(JSON.parse(JSON.stringify(g)), ['notes', 'calendar']);
  assert.deepEqual(loaded, [{ id: 'notes' }, { id: 'calendar', color: 'teal' }]);
});
test('solo groups: join chains() as one-card chains in screen order, and merge away once connected', async () => {
  const { connectionChains, normalizeSoloGroups, addConnection } = await import('../../assets/js/lib/connections.js');
  const order = ['weather', 'news', 'notes', 'links', 'sites', 'calendar'];
  let conns = [{ a: 'links', b: 'sites' }, { a: 'news', b: 'calendar' }];
  let solos = [{ id: 'weather', color: 'amber' }, { id: 'notes' }];
  let chains = connectionChains(conns, order, solos);
  assert.deepEqual(chains.map((c) => c.ids), [['weather'], ['news', 'calendar'], ['notes'], ['links', 'sites']]);
  assert.deepEqual(chains[0], { ids: ['weather'], connections: [], path: true, soloGroup: true, color: 'amber' });
  assert.equal(chains[2].color, 'pine');
  assert.equal(chains[1].soloGroup, undefined);
  // Connecting the solo card merges it into the new chain; its solo entry is dropped.
  conns = addConnection(conns, 'notes', 'links');
  solos = normalizeSoloGroups(solos, null, conns);
  assert.deepEqual(solos, [{ id: 'weather', color: 'amber' }]);
  chains = connectionChains(conns, order, solos);
  assert.deepEqual(chains.map((c) => c.ids), [['weather'], ['news', 'calendar'], ['notes', 'links', 'sites']]);
  // A stale solo entry for a connected card is ignored.
  assert.equal(connectionChains(conns, order, [{ id: 'links' }]).length, 2);
  assert.deepEqual(connectionChains([], order, [{ id: 'notes' }]).map((c) => c.ids), [['notes']]);
  assert.deepEqual(connectionChains([], [], []), []);
});
test('legend colors in use include solo group colors', async () => {
  const { legendColorsInUse } = await import('../../assets/js/lib/connections.js');
  assert.deepEqual(legendColorsInUse([{ a: 'a', b: 'b' }], { blue: 'Solo' }, [{ id: 'notes', color: 'blue' }]), [
    { id: 'pine', name: '' }, { id: 'blue', name: 'Solo' },
  ]);
});

test('chain order: key is sorted member ids; normalize drops bad and duplicate keys', async () => {
  const { chainKey, normalizeChainOrder } = await import('../../assets/js/lib/connections.js');
  assert.equal(chainKey({ ids: ['weather', 'calendar', 'news'] }), 'calendar|news|weather');
  assert.equal(chainKey(['notes']), 'notes');
  assert.equal(chainKey(null), '');
  assert.deepEqual(normalizeChainOrder(['b', 'a', 'b', '', 3, null, 'c']), ['b', 'a', 'c']);
  assert.deepEqual(normalizeChainOrder('nope'), []);
});

test('chain order: custom order applies, new groups append in screen order, stale keys are pruned', async () => {
  const { connectionChains, orderChains, chainKey } = await import('../../assets/js/lib/connections.js');
  const order = ['weather', 'news', 'notes', 'links', 'sites', 'calendar', 'stocks'];
  const conns = [{ a: 'news', b: 'calendar' }, { a: 'links', b: 'sites' }];
  const solos = [{ id: 'weather', color: 'amber' }, { id: 'notes' }];
  const chains = connectionChains(conns, order, solos);
  assert.deepEqual(chains.map(chainKey), ['weather', 'calendar|news', 'notes', 'links|sites']);
  // No saved order: default screen order.
  assert.deepEqual(orderChains(chains, []).map(chainKey), ['weather', 'calendar|news', 'notes', 'links|sites']);
  // Custom order mixing solo groups and connected chains.
  assert.deepEqual(orderChains(chains, ['links|sites', 'notes', 'weather', 'calendar|news']).map(chainKey),
    ['links|sites', 'notes', 'weather', 'calendar|news']);
  // Saved order names only some groups: the rest follow in screen order.
  assert.deepEqual(orderChains(chains, ['notes', 'gone|away', 'links|sites']).map(chainKey),
    ['notes', 'links|sites', 'weather', 'calendar|news']);
  // A new solo group is appended after the ordered ones.
  const more = connectionChains(conns, order, [...solos, { id: 'stocks' }]);
  assert.deepEqual(orderChains(more, ['links|sites', 'notes']).map(chainKey),
    ['links|sites', 'notes', 'weather', 'calendar|news', 'stocks']);
  // A removed group (stale key) is ignored.
  const fewer = connectionChains(conns, order, [{ id: 'notes' }]);
  assert.deepEqual(orderChains(fewer, ['weather', 'links|sites', 'calendar|news', 'notes']).map(chainKey),
    ['links|sites', 'calendar|news', 'notes']);
  assert.deepEqual(orderChains(null, ['a']), []);
});

test('chain order: moving a group returns the full new order', async () => {
  const { connectionChains, moveChainInOrder } = await import('../../assets/js/lib/connections.js');
  const order = ['weather', 'news', 'notes', 'links', 'sites', 'calendar'];
  const chains = connectionChains([{ a: 'news', b: 'calendar' }, { a: 'links', b: 'sites' }], order, [{ id: 'weather' }, { id: 'notes' }]);
  assert.deepEqual(moveChainInOrder(chains, [], 'links|sites', 0), ['links|sites', 'weather', 'calendar|news', 'notes']);
  assert.deepEqual(moveChainInOrder(chains, [], 'weather', 2), ['calendar|news', 'notes', 'weather', 'links|sites']);
  assert.deepEqual(moveChainInOrder(chains, ['notes', 'weather'], 'notes', 3), ['weather', 'calendar|news', 'links|sites', 'notes']);
  // Out-of-range targets clamp; unknown keys leave the order as displayed.
  assert.deepEqual(moveChainInOrder(chains, [], 'weather', 99), ['calendar|news', 'notes', 'links|sites', 'weather']);
  assert.deepEqual(moveChainInOrder(chains, ['notes'], 'missing', 0), ['notes', 'weather', 'calendar|news', 'links|sites']);
});
