// Links: internal app links vs external web links.

// Internal = relative path / hash, same host as the app, or localhost.
export function isInternal(href, appHost = '') {
  const s = String(href || '').trim();
  if (!s) return false;
  if (/^(\/|\.|#|\?)/.test(s) || !/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w-]+(\.[\w-]+)+/.test(s)) return true;
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || (!!appHost && host === appHost.toLowerCase());
  } catch (e) {
    return false;
  }
}

// Adds https:// to bare domains, trims fields, fills kind if missing.
export function normalizeLink(input, appHost = '') {
  let href = String(input.href || '').trim();
  if (href && /^[\w-]+(\.[\w-]+)+(\/|$|:)/.test(href) && !/^[a-z][a-z0-9+.-]*:/i.test(href)) href = 'https://' + href;
  const label = String(input.label || '').trim() || href.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const kind = input.kind === 'internal' || input.kind === 'external' ? input.kind : (isInternal(href, appHost) ? 'internal' : 'external');
  return { ...input, href, label, kind, group: String(input.group || '').trim() };
}

export function linkGroup(link) {
  return link.group || (link.kind === 'internal' ? 'Internal apps' : 'Web');
}

// Saved section names, cleaned the same way as collapsed groups.
export function normalizeGroupOrder(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter((id) => typeof id === 'string' && id))];
}

export function groupLinks(links, groupOrder = []) {
  const groups = new Map();
  for (const l of [...links].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.label.localeCompare(b.label))) {
    const g = linkGroup(l);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(l);
  }
  const present = [...groups.keys()];
  const saved = normalizeGroupOrder(groupOrder).filter((g) => groups.has(g));
  const rest = present.filter((g) => !saved.includes(g));
  return [...saved, ...rest].map((g) => [g, groups.get(g)]);
}

function swapAt(list, from, direction) {
  const to = from + direction;
  if (![-1, 1].includes(direction) || from < 0 || to < 0 || to >= list.length) return null;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// Move a link one place within its section. Returns the section's links with orders 0..n-1.
export function moveLinkInGroup(links, groupOrder, group, id, direction) {
  const items = groupLinks(links, groupOrder).find(([g]) => g === group)?.[1] || [];
  const next = swapAt(items, items.findIndex((l) => l.id === id), direction);
  return next ? next.map((l, i) => ({ ...l, order: i })) : [];
}

// Move a section one place. Returns the full list of current section names in the new order.
export function moveGroup(links, groupOrder, name, direction) {
  const names = groupLinks(links, groupOrder).map(([g]) => g);
  return swapAt(names, names.indexOf(name), direction) || names;
}

// Display: 'list' (default) or 'cards'. Anything else falls back to list.
export function normalizeView(view) {
  return view === 'cards' ? 'cards' : 'list';
}

// Collapsed group headings: a list of group names in the 'links.collapsed' setting.
// Groups not listed are expanded (the default).
export function normalizeCollapsed(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter((id) => typeof id === 'string' && id))];
}

export function isCollapsed(collapsed, id) {
  return normalizeCollapsed(collapsed).includes(id);
}

export function toggleCollapsed(collapsed, id) {
  const list = normalizeCollapsed(collapsed);
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}
