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

export function groupLinks(links) {
  const groups = new Map();
  for (const l of [...links].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.label.localeCompare(b.label))) {
    const g = l.group || (l.kind === 'internal' ? 'Internal apps' : 'Web');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(l);
  }
  return [...groups.entries()];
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
