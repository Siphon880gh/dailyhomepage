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
    out.push(c.a < c.b ? { a: c.a, b: c.b } : { a: c.b, b: c.a });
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
