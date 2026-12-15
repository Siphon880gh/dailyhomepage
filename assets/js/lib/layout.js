// Dashboard layout: ordered list of { id, hidden, wide, expanded }. Pure functions.
// expanded = the card spans the full grid row.

export function defaultLayout(modules) {
  return modules.map((m) => ({ id: m.id, hidden: false, wide: !!m.defaultWide, expanded: false }));
}

// Keep saved order/flags for known modules, drop unknown ids, append new modules (visible),
// unless the module names `insertAfter`.
export function normalizeLayout(saved, modules) {
  const known = new Map(modules.map((m) => [m.id, m]));
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(saved) ? saved : []) {
    if (item && known.has(item.id) && !seen.has(item.id)) {
      seen.add(item.id);
      out.push({ id: item.id, hidden: !!item.hidden, wide: !!item.wide, expanded: !!item.expanded });
    }
  }
  for (const m of modules) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    const item = { id: m.id, hidden: false, wide: !!m.defaultWide, expanded: false };
    // A module with `insertAfter` joins a saved layout right after that module (appended if it's missing).
    const at = m.insertAfter ? out.findIndex((x) => x.id === m.insertAfter) : -1;
    if (at < 0) out.push(item); else out.splice(at + 1, 0, item);
  }
  return out;
}

// Move among the full list; dir = -1 (up) or +1 (down). Skips over hidden modules.
export function moveModule(layout, id, dir) {
  const list = layout.map((x) => ({ ...x }));
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return list;
  let j = i + dir;
  while (j >= 0 && j < list.length && list[j].hidden) j += dir;
  if (j < 0 || j >= list.length) return list;
  const [item] = list.splice(i, 1);
  list.splice(j, 0, item);
  return list;
}

export function toggleHidden(layout, id) {
  return layout.map((x) => (x.id === id ? { ...x, hidden: !x.hidden } : { ...x }));
}

export function toggleWide(layout, id) {
  return layout.map((x) => (x.id === id ? { ...x, wide: !x.wide } : { ...x }));
}

export function toggleExpanded(layout, id) {
  return layout.map((x) => (x.id === id ? { ...x, expanded: !x.expanded } : { ...x }));
}

export const visibleItems = (layout) => layout.filter((x) => !x.hidden);
export const hiddenItems = (layout) => layout.filter((x) => x.hidden);

// Apply a new order for the visible modules (e.g. after drag and drop).
// Hidden modules keep their slots; visible ids missing from `ids` keep their relative order at the end.
export function reorderVisible(layout, ids) {
  const list = layout.map((x) => ({ ...x }));
  const byId = new Map(list.map((x) => [x.id, x]));
  const queue = [...new Set(ids)].filter((id) => byId.has(id) && !byId.get(id).hidden);
  const rest = list.filter((x) => !x.hidden && !queue.includes(x.id)).map((x) => x.id);
  const order = [...queue, ...rest];
  let k = 0;
  return list.map((x) => (x.hidden ? x : byId.get(order[k++])));
}
