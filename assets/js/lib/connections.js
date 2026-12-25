// Module connections: unordered pairs { a, b } of module ids, plus line routing. Pure functions.

const keyOf = (a, b) => (a < b ? a + '\u0000' + b : b + '\u0000' + a);

// Drop bad entries, self-links, duplicates (either order) and, when given, pairs naming unknown modules.
export function normalizeConnections(list, knownIds = null) {
  const known = knownIds ? new Set(knownIds) : null;
  const seen = new Set();
  const out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c.a !== 'string' || typeof c.b !== 'string' || c.a === c.b) continue;
    if (known && (!known.has(c.a) || !known.has(c.b))) continue;
    const k = keyOf(c.a, c.b);
    if (seen.has(k)) continue;
    seen.add(k);
    const pair = c.a < c.b ? { a: c.a, b: c.b } : { a: c.b, b: c.a };
    // Optional line color; the default color is left out so older { a, b } pairs stay as they were.
    if (isLineColor(c.color) && c.color !== DEFAULT_LINE_COLOR) pair.color = c.color;
    out.push(pair);
  }
  return out;
}

export const hasConnection = (list, a, b) => list.some((c) => keyOf(c.a, c.b) === keyOf(a, b));

export function addConnection(list, a, b) {
  return normalizeConnections([...list, { a, b }]);
}

export function removeConnection(list, a, b) {
  return list.filter((c) => keyOf(c.a, c.b) !== keyOf(a, b));
}

const mid = (a, b) => (a + b) / 2;
const round = (n) => Math.round(n * 10) / 10;

/**
 * Route a line between two card rectangles ({ left, top, right, bottom }).
 * Returns { kind: 'horizontal' | 'vertical' | 'elbow', points: [{ x, y }...], mid: { x, y } }.
 * - Same row (vertical ranges overlap and cards don't overlap horizontally): horizontal line
 *   between the facing sides, at the middle of the vertical overlap.
 * - Stacked (horizontal ranges overlap and cards don't overlap vertically): straight vertical line
 *   between facing edges, at the middle of the horizontal overlap.
 * - Otherwise (offset): elbow from the upper card's bottom center down to the middle of the gap,
 *   across, then down to the lower card's top center.
 */
export function routeConnection(r1, r2) {
  const vOverlap = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
  const hOverlap = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
  let kind; let points;
  if (vOverlap > 0 && hOverlap <= 0) {
    const [l, r] = r1.left <= r2.left ? [r1, r2] : [r2, r1];
    const y = mid(Math.max(r1.top, r2.top), Math.min(r1.bottom, r2.bottom));
    kind = 'horizontal';
    points = [{ x: l.right, y }, { x: r.left, y }];
  } else if (hOverlap > 0 && vOverlap <= 0) {
    const [u, d] = r1.top <= r2.top ? [r1, r2] : [r2, r1];
    const x = mid(Math.max(r1.left, r2.left), Math.min(r1.right, r2.right));
    kind = 'vertical';
    points = [{ x, y: u.bottom }, { x, y: d.top }];
  } else {
    const c1 = mid(r1.top, r1.bottom); const c2 = mid(r2.top, r2.bottom);
    const [u, d] = c1 <= c2 ? [r1, r2] : [r2, r1];
    const x1 = mid(u.left, u.right); const x2 = mid(d.left, d.right);
    // Middle of the vertical gap; if the cards overlap vertically, use the middle between centers.
    const my = d.top >= u.bottom ? mid(u.bottom, d.top) : mid(c1, c2);
    kind = 'elbow';
    points = [{ x: x1, y: u.bottom }, { x: x1, y: my }, { x: x2, y: my }, { x: x2, y: d.top }];
  }
  points = points.map((p) => ({ x: round(p.x), y: round(p.y) }));
  return { kind, points, mid: pathMidpoint(points) };
}

// Point halfway along a polyline (by length).
export function pathMidpoint(points) {
  const segs = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segs.push(len);
    total += len;
  }
  let want = total / 2;
  for (let i = 0; i < segs.length; i++) {
    if (want <= segs[i] || i === segs.length - 1) {
      const t = segs[i] ? Math.min(1, want / segs[i]) : 0;
      return { x: round(points[i].x + (points[i + 1].x - points[i].x) * t), y: round(points[i].y + (points[i + 1].y - points[i].y) * t) };
    }
    want -= segs[i];
  }
  return { ...points[0] };
}

export const pointsToPath = (points) => points.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' ');

// ---- Obstacle-aware orthogonal routing through the gutters ----

const SIDES = ['top', 'right', 'bottom', 'left'];
const OUT = { top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

function portOf(r, side, out) {
  const cx = (r.left + r.right) / 2; const cy = (r.top + r.bottom) / 2;
  if (side === 'top') return { x: cx, y: r.top - out };
  if (side === 'bottom') return { x: cx, y: r.bottom + out };
  if (side === 'left') return { x: r.left - out, y: cy };
  return { x: r.right + out, y: cy };
}
function anchorOf(r, side) {
  const cx = (r.left + r.right) / 2; const cy = (r.top + r.bottom) / 2;
  if (side === 'top') return { x: cx, y: r.top };
  if (side === 'bottom') return { x: cx, y: r.bottom };
  if (side === 'left') return { x: r.left, y: cy };
  return { x: r.right, y: cy };
}

// Does an axis-aligned segment pass through the interior of rect r (touching an edge is fine)?
function hitsRect(p, q, r) {
  const eps = 0.01;
  if (Math.abs(p.y - q.y) < eps) {
    if (p.y <= r.top + eps || p.y >= r.bottom - eps) return false;
    return Math.max(p.x, q.x) > r.left + eps && Math.min(p.x, q.x) < r.right - eps;
  }
  if (Math.abs(p.x - q.x) < eps) {
    if (p.x <= r.left + eps || p.x >= r.right - eps) return false;
    return Math.max(p.y, q.y) > r.top + eps && Math.min(p.y, q.y) < r.bottom - eps;
  }
  return true;
}

const inflate = (r, m) => ({ left: r.left - m, top: r.top - m, right: r.right + m, bottom: r.bottom + m });

function simplify(points) {
  const out = [];
  for (const p of points) {
    const n = out.length;
    if (n && Math.abs(out[n - 1].x - p.x) < 0.01 && Math.abs(out[n - 1].y - p.y) < 0.01) continue;
    if (n >= 2) {
      const a = out[n - 2]; const b = out[n - 1];
      if ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - p.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - p.y) < 0.01)) { out[n - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}

// A* on the orthogonal grid; state = node + direction, cost = length + bend penalty.
function findPath(nodes, adj, start, goal, bend) {
  const key = (n, d) => n + ':' + d;
  const dist = new Map(); const prev = new Map();
  const open = [{ n: start, d: 'none', g: 0 }];
  dist.set(key(start, 'none'), 0);
  const h = (n) => Math.abs(nodes[n].x - nodes[goal].x) + Math.abs(nodes[n].y - nodes[goal].y);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].g + h(open[i].n) < open[bi].g + h(open[bi].n)) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur.g > (dist.get(key(cur.n, cur.d)) ?? Infinity)) continue;
    if (cur.n === goal) {
      const path = []; let k = key(cur.n, cur.d);
      while (k !== undefined) { path.push(Number(k.split(':')[0])); k = prev.get(k); }
      return { cost: cur.g, nodes: path.reverse() };
    }
    for (const e of adj.get(cur.n) || []) {
      const turn = cur.d !== 'none' && cur.d !== e.d ? bend : 0;
      const g = cur.g + e.len + turn;
      const k = key(e.to, e.d);
      if (g < (dist.get(k) ?? Infinity)) {
        dist.set(k, g);
        prev.set(k, key(cur.n, cur.d));
        open.push({ n: e.to, d: e.d, g });
      }
    }
  }
  return null;
}

/**
 * Route a connection between cards A and B without crossing any card.
 * rects: all visible card rects ({ id, left, top, right, bottom }); A and B are two of them.
 * Returns { kind, points, mid } with points from A's border to B's border.
 */
export function routeAround(A, B, rects, { margin = 3, stub = 9, bend = 40 } = {}) {
  const base = routeConnection(A, B);
  const others = rects.filter((r) => r !== A && r !== B && r.id !== A.id && r.id !== B.id);
  const clear = (pts, obstacles) => {
    for (let i = 1; i < pts.length; i++) for (const o of obstacles) if (hitsRect(pts[i - 1], pts[i], o)) return false;
    return true;
  };
  // Adjacent cards: keep the straight line when nothing is in the way.
  if (base.kind !== 'elbow' && clear(base.points, others)) return base;

  const obstacles = rects.map((r) => inflate(r, margin));
  const xs = new Set(); const ys = new Set();
  for (const o of obstacles) { xs.add(o.left); xs.add(o.right); ys.add(o.top); ys.add(o.bottom); }
  // Gutter midlines between neighbouring card edges, and lanes outside the grid.
  const addMid = (set, vals) => {
    const v = [...vals].sort((a, b) => a - b);
    for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] > 1) set.add((v[i] + v[i - 1]) / 2);
  };
  const xsAll = new Set(xs); const ysAll = new Set(ys);
  addMid(xsAll, xs); addMid(ysAll, ys);
  const minX = Math.min(...xs) - 12; const maxX = Math.max(...xs) + 12;
  const minY = Math.min(...ys) - 12; const maxY = Math.max(...ys) + 12;
  xsAll.add(minX); xsAll.add(maxX); ysAll.add(minY); ysAll.add(maxY);

  const ports = [];
  for (const [card, which] of [[A, 'a'], [B, 'b']]) for (const side of SIDES) {
    const pt = portOf(card, side, stub);
    xsAll.add(pt.x); ysAll.add(pt.y);
    ports.push({ which, side, pt });
  }
  const X = [...xsAll].sort((a, b) => a - b); const Y = [...ysAll].sort((a, b) => a - b);
  const nodes = []; const index = new Map();
  for (const y of Y) for (const x of X) {
    const inside = obstacles.some((o) => x > o.left + 0.01 && x < o.right - 0.01 && y > o.top + 0.01 && y < o.bottom - 0.01);
    index.set(x + ',' + y, inside ? -1 : nodes.length);
    if (!inside) nodes.push({ x, y });
  }
  const idOf = (p) => index.get(p.x + ',' + p.y);
  const adj = new Map();
  const link = (i, j, d1, d2) => {
    const len = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
    if (!adj.has(i)) adj.set(i, []); if (!adj.has(j)) adj.set(j, []);
    adj.get(i).push({ to: j, d: d1, len });
    adj.get(j).push({ to: i, d: d2, len });
  };
  for (const y of Y) {
    let prev = -1;
    for (const x of X) {
      const id = index.get(x + ',' + y);
      if (id < 0) { prev = -1; continue; }
      if (prev >= 0 && !obstacles.some((o) => hitsRect(nodes[prev], nodes[id], o))) link(prev, id, 'h', 'h');
      prev = id;
    }
  }
  for (const x of X) {
    let prev = -1;
    for (const y of Y) {
      const id = index.get(x + ',' + y);
      if (id < 0) { prev = -1; continue; }
      if (prev >= 0 && !obstacles.some((o) => hitsRect(nodes[prev], nodes[id], o))) link(prev, id, 'v', 'v');
      prev = id;
    }
  }

  let best = null;
  for (const pa of ports.filter((p) => p.which === 'a')) for (const pb of ports.filter((p) => p.which === 'b')) {
    const s = idOf(pa.pt); const g = idOf(pb.pt);
    if (s === undefined || g === undefined || s < 0 || g < 0) continue;
    const res = findPath(nodes, adj, s, g, bend);
    if (!res) continue;
    // Prefer leaving from sides that face each other slightly.
    if (!best || res.cost < best.cost) best = { ...res, pa, pb };
  }
  if (!best) return base; // give up: fall back to the simple route
  const pts = [anchorOf(A, best.pa.side), ...best.nodes.map((n) => ({ ...nodes[n] })), anchorOf(B, best.pb.side)];
  const points = simplify(pts).map((p) => ({ x: round(p.x), y: round(p.y) }));
  const bends = points.length - 2;
  const kind = bends === 0 ? base.kind === 'elbow' ? (points[0].x === points[1].x ? 'vertical' : 'horizontal') : base.kind : 'elbow';
  return { kind, points, mid: pathMidpoint(points) };
}

// SVG path through points with rounded corners.
export function roundedPath(points, radius = 8) {
  if (points.length < 3) return pointsToPath(points);
  let d = 'M' + points[0].x + ' ' + points[0].y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]; const b = points[i]; const c = points[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y); const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const p1 = { x: b.x + ((a.x - b.x) / (l1 || 1)) * r, y: b.y + ((a.y - b.y) / (l1 || 1)) * r };
    const p2 = { x: b.x + ((c.x - b.x) / (l2 || 1)) * r, y: b.y + ((c.y - b.y) / (l2 || 1)) * r };
    d += ' L' + round(p1.x) + ' ' + round(p1.y) + ' Q' + b.x + ' ' + b.y + ' ' + round(p2.x) + ' ' + round(p2.y);
  }
  const last = points[points.length - 1];
  return d + ' L' + last.x + ' ' + last.y;
}

// True if any segment of the polyline passes through the interior of rect.
export function pathHitsRect(points, rect) {
  for (let i = 1; i < points.length; i++) if (hitsRect(points[i - 1], points[i], rect)) return true;
  return false;
}

// ---- Line colors and the legend ----

// Fixed palette. The CSS variables --line-<id> hold the actual colors for light and dark themes.
export const LINE_COLORS = [
  { id: 'pine', label: 'Pine' },
  { id: 'blue', label: 'Blue' },
  { id: 'violet', label: 'Violet' },
  { id: 'rose', label: 'Rose' },
  { id: 'amber', label: 'Amber' },
  { id: 'teal', label: 'Teal' },
  { id: 'slate', label: 'Slate' },
];
export const DEFAULT_LINE_COLOR = 'pine';
export const isLineColor = (id) => LINE_COLORS.some((c) => c.id === id);
export const colorOf = (c) => (c && isLineColor(c.color) ? c.color : DEFAULT_LINE_COLOR);

export function setConnectionColor(list, a, b, color) {
  const k = keyOf(a, b);
  return normalizeConnections(list.map((c) => (keyOf(c.a, c.b) === k ? { a: c.a, b: c.b, color } : c)));
}

// Paint every named pair with one color. Pairs that are not in the list are ignored.
// An unknown color leaves the list unchanged.
export function recolorConnections(list, pairs, toId) {
  if (!isLineColor(toId)) return normalizeConnections(list);
  let next = normalizeConnections(list);
  for (const p of Array.isArray(pairs) ? pairs : []) {
    if (!p || typeof p.a !== 'string' || typeof p.b !== 'string' || p.a === p.b) continue;
    next = setConnectionColor(next, p.a, p.b, toId);
  }
  return next;
}

export const LEGEND_NAME_MAX = 40;

// Legend names keyed by color id. Drops unknown colors and non-strings; trims and caps names.
export function normalizeLegend(saved) {
  const out = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const { id } of LINE_COLORS) {
    const v = saved[id];
    if (typeof v !== 'string') continue;
    const name = v.trim().slice(0, LEGEND_NAME_MAX);
    if (name) out[id] = name;
  }
  return out;
}

export function setLegendName(legend, colorId, name) {
  if (!isLineColor(colorId)) return normalizeLegend(legend);
  return normalizeLegend({ ...legend, [colorId]: typeof name === 'string' ? name : '' });
}

// Move a color's legend name onto another color. An existing destination name is kept.
// The source name is dropped either way, so an unused color doesn't keep a hidden label.
export function moveLegendName(legend, fromId, toId) {
  const names = normalizeLegend(legend);
  if (!isLineColor(fromId) || !isLineColor(toId) || fromId === toId) return names;
  const fromName = names[fromId];
  if (!fromName) return names;
  const next = { ...names };
  delete next[fromId];
  if (!next[toId]) next[toId] = fromName;
  return normalizeLegend(next);
}

// Which connections to draw. A missing or unknown solo pair shows every connection.
export function shownConnections(list, soloA = null, soloB = null) {
  const all = Array.isArray(list) ? list : [];
  if (typeof soloA !== 'string' || typeof soloB !== 'string' || soloA === soloB) return all;
  const k = keyOf(soloA, soloB);
  const matches = all.filter((c) => c && typeof c.a === 'string' && typeof c.b === 'string' && keyOf(c.a, c.b) === k);
  return matches.length ? matches : all;
}

// The chain Left/Right should show alone, as an index into the legend's list of chains.
// step 1 moves forward, -1 backward, wrapping. With no current chain (currentIndex -1),
// forward starts at the first chain and backward at the last.
export function stepShownIndex(length, currentIndex = -1, step = 1) {
  if (!Number.isInteger(length) || length <= 0 || (step !== 1 && step !== -1)) return -1;
  const i = Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex < length ? currentIndex : (step > 0 ? -1 : 0);
  return (i + step + length) % length;
}

/**
 * Chains: groups of cards linked to each other, directly or through other cards, whatever the line colors.
 * order: module ids in screen order. Chains, and the cards inside each chain, follow it.
 * Solo groups (cards with no connections made their own group) join in as one-card chains
 * { ids: [id], connections: [], path: true, soloGroup: true, color }, placed by screen order.
 * Returns [{ ids, connections, path }]. path is true when the cards form a single line (no branches, no loop);
 * ids then run from one end of it to the other.
 */
export function connectionChains(list, order = [], soloGroups = []) {
  const all = (Array.isArray(list) ? list : []).filter((c) => c && typeof c.a === 'string' && typeof c.b === 'string' && c.a !== c.b);
  const rank = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]));
  const cmp = (x, y) => (rank.get(x) ?? Infinity) - (rank.get(y) ?? Infinity) || (x < y ? -1 : x > y ? 1 : 0);
  const adj = new Map();
  const link = (x, y) => { if (!adj.has(x)) adj.set(x, new Set()); adj.get(x).add(y); };
  for (const c of all) { link(c.a, c.b); link(c.b, c.a); }
  const seen = new Set();
  const chains = [];
  for (const first of [...adj.keys()].sort(cmp)) {
    if (seen.has(first)) continue;
    const members = [];
    const queue = [first];
    seen.add(first);
    while (queue.length) {
      const id = queue.shift();
      members.push(id);
      for (const n of adj.get(id)) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    }
    const inChain = new Set(members);
    const connections = all.filter((c) => inChain.has(c.a));
    const pairs = new Set(connections.map((c) => keyOf(c.a, c.b)));
    const path = members.every((id) => adj.get(id).size <= 2) && pairs.size === members.length - 1;
    const start = path ? members.filter((id) => adj.get(id).size === 1).sort(cmp)[0] : members.sort(cmp)[0];
    const ids = [];
    const visit = (id) => {
      if (ids.includes(id)) return;
      ids.push(id);
      for (const n of [...adj.get(id)].sort(cmp)) visit(n);
    };
    visit(start);
    chains.push({ ids, connections, path });
  }
  const linked = new Set(adj.keys());
  const solos = normalizeSoloGroups(soloGroups).filter((g) => !linked.has(g.id));
  if (solos.length) {
    for (const g of solos) chains.push({ ids: [g.id], connections: [], path: true, soloGroup: true, color: colorOf(g) });
    const chainRank = (ch) => Math.min(...ch.ids.map((id) => rank.get(id) ?? Infinity));
    chains.sort((x, y) => chainRank(x) - chainRank(y) || cmp(x.ids.slice().sort(cmp)[0], y.ids.slice().sort(cmp)[0]));
  }
  return chains;
}

// ---- Solo groups: a card with no connections that is its own group ----
// Saved as [{ id, color? }] (settings key layout.soloGroups). The default color is left out.
// A card that has any connection can't be a solo group, so such entries are dropped when connections are given.

export function normalizeSoloGroups(list, knownIds = null, connections = null) {
  const known = knownIds ? new Set(knownIds) : null;
  const linked = new Set();
  for (const c of Array.isArray(connections) ? connections : []) {
    if (c && typeof c.a === 'string' && typeof c.b === 'string') { linked.add(c.a); linked.add(c.b); }
  }
  const seen = new Set();
  const out = [];
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || typeof g.id !== 'string' || !g.id || seen.has(g.id)) continue;
    if (known && !known.has(g.id)) continue;
    if (linked.has(g.id)) continue;
    seen.add(g.id);
    const entry = { id: g.id };
    if (isLineColor(g.color) && g.color !== DEFAULT_LINE_COLOR) entry.color = g.color;
    out.push(entry);
  }
  return out;
}

// True when the card has no connection to another card.
export function isStandalone(connections, id) {
  return !(Array.isArray(connections) ? connections : []).some((c) => c && (c.a === id || c.b === id));
}

export const isSoloGroup = (list, id) => (Array.isArray(list) ? list : []).some((g) => g && g.id === id);

// Make a standalone card its own group, in the color a new connection line would get.
export function addSoloGroup(list, id, connections = [], color = DEFAULT_LINE_COLOR) {
  if (typeof id !== 'string' || !id || !isStandalone(connections, id)) return normalizeSoloGroups(list, null, connections);
  return normalizeSoloGroups([...normalizeSoloGroups(list, null, connections).filter((g) => g.id !== id), { id, color }], null, connections);
}

export function removeSoloGroup(list, id) {
  return normalizeSoloGroups(list).filter((g) => g.id !== id);
}

export function setSoloGroupColor(list, id, color) {
  if (!isLineColor(color)) return normalizeSoloGroups(list);
  return normalizeSoloGroups(normalizeSoloGroups(list).map((g) => (g.id === id ? { id, color } : g)));
}

// Colors used by at least one connection or solo group, in palette order.
export function legendColorsInUse(connections, legend, soloGroups = []) {
  const used = new Set([...(connections || []).map(colorOf), ...(soloGroups || []).map(colorOf)]);
  const names = normalizeLegend(legend);
  return LINE_COLORS.filter((c) => used.has(c.id)).map((c) => ({ id: c.id, name: names[c.id] || '' }));
}

// ---- Custom cycling order for the legend's chains ----
// Saved as a list of chain keys (settings key layout.chainOrder). A chain's key is its member
// ids sorted and joined with '|', so it stays the same whichever card the chain starts from.

export function chainKey(chain) {
  const ids = Array.isArray(chain) ? chain : (chain && Array.isArray(chain.ids) ? chain.ids : []);
  return ids.filter((id) => typeof id === 'string').slice().sort().join('|');
}

// Keeps non-empty strings, drops duplicates (first wins).
export function normalizeChainOrder(saved) {
  const out = [];
  for (const k of Array.isArray(saved) ? saved : []) {
    if (typeof k !== 'string' || !k || out.includes(k)) continue;
    out.push(k);
  }
  return out;
}

// Chains in the saved custom order; chains not in it (new ones) follow in their default
// screen order. Saved keys for chains that no longer exist are ignored.
export function orderChains(chains, savedOrder) {
  const list = Array.isArray(chains) ? chains.slice() : [];
  const order = normalizeChainOrder(savedOrder);
  if (!order.length) return list;
  const rank = new Map(order.map((k, i) => [k, i]));
  const known = [];
  const fresh = [];
  for (const ch of list) (rank.has(chainKey(ch)) ? known : fresh).push(ch);
  known.sort((a, b) => rank.get(chainKey(a)) - rank.get(chainKey(b)));
  return [...known, ...fresh];
}

// Move the chain with this key to finalIndex in the current displayed order.
// Returns the full list of keys in the new order (stale saved keys are dropped).
export function moveChainInOrder(chains, savedOrder, key, finalIndex) {
  const keys = orderChains(chains, savedOrder).map(chainKey);
  const from = keys.indexOf(key);
  if (from < 0 || !Number.isInteger(finalIndex)) return keys;
  keys.splice(from, 1);
  keys.splice(Math.max(0, Math.min(keys.length, finalIndex)), 0, key);
  return keys;
}
