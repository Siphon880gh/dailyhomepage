// Status Checkers categories and the private seed file (RDH-6).
// Archived and Default are fixed at the top. Empty groups are hidden.
// Each checker carries a categoryId (missing/unknown = Default).
import { normalizeMdFile } from './markdown.js';
import { uid } from './util.js';
import { normalizeInterval, classifyTarget, normalizeStartDate } from './visits.js';

export const DEFAULT_CATEGORY_ID = 'default';
export const DEFAULT_CATEGORY = Object.freeze({ id: DEFAULT_CATEGORY_ID, name: 'Default' });
export const ARCHIVED_CATEGORY = Object.freeze({ id: 'archived', name: 'Archived' });
export const isArchivedCategory = (c) => c.id === ARCHIVED_CATEGORY.id || cleanName(c.name).toLowerCase() === 'archived';
export const isFixedCategory = (c) => c.id === DEFAULT_CATEGORY_ID || isArchivedCategory(c);

const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

// Retain an existing Archived id so its checkers keep their membership.
export function normalizeCategories(list) {
  const archived = (Array.isArray(list) ? list : []).find((c) => c && c.id && c.id !== DEFAULT_CATEGORY_ID && isArchivedCategory(c));
  const out = [{ ...ARCHIVED_CATEGORY, id: archived?.id || ARCHIVED_CATEGORY.id }, { ...DEFAULT_CATEGORY }];
  const seen = new Set(out.map((c) => c.id));
  for (const c of Array.isArray(list) ? list : []) {
    const name = cleanName(c && c.name);
    if (!c || !c.id || seen.has(c.id) || !name) continue;
    seen.add(c.id);
    out.push({ id: String(c.id), name });
  }
  return out;
}

export function categoryIdOf(site, categories) {
  const id = site && site.categoryId;
  return id && categories.some((c) => c.id === id) ? id : DEFAULT_CATEGORY_ID;
}

// [{ category, sites }] in category order; categories without checkers are left out.
export function groupByCategory(sites, categories) {
  const cats = normalizeCategories(categories);
  const buckets = new Map(cats.map((c) => [c.id, []]));
  for (const s of sites) buckets.get(categoryIdOf(s, cats)).push(s);
  return cats.filter((c) => buckets.get(c.id).length).map((c) => ({ category: c, sites: buckets.get(c.id) }));
}

const findByName = (cats, name) => cats.find((c) => c.name.toLowerCase() === name.toLowerCase());

// Adds a category (or returns the existing one with that name). -> { categories, id }
export function addCategory(categories, name, makeId = () => 'cat-' + uid()) {
  const cats = normalizeCategories(categories);
  const clean = cleanName(name);
  if (!clean) return { categories: cats, id: null };
  const existing = findByName(cats, clean);
  if (existing) return { categories: cats, id: existing.id };
  const id = makeId();
  return { categories: [...cats, { id, name: clean }], id };
}

export function renameCategory(categories, id, name) {
  const cats = normalizeCategories(categories);
  const clean = cleanName(name);
  if (cats.some((c) => c.id === id && isFixedCategory(c)) || !clean) return cats;
  const clash = findByName(cats, clean);
  if (clash && clash.id !== id) return cats;
  return cats.map((c) => (c.id === id ? { ...c, name: clean } : c));
}

// Removes a category; its checkers move to Default. -> { categories, moved: [changed site records] }
export function deleteCategory(categories, sites, id) {
  const cats = normalizeCategories(categories);
  if (cats.some((c) => c.id === id && isFixedCategory(c))) return { categories: cats, moved: [] };
  const moved = sites.filter((s) => s.categoryId === id).map((s) => ({ ...s, categoryId: DEFAULT_CATEGORY_ID }));
  return { categories: cats.filter((c) => c.id !== id), moved };
}

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
export const urlKey = (u) => String(u ?? '').trim().replace(/\/+$/, '').toLowerCase();

// Builds the checker list and categories from the private seed file.
// seed: { categories?: [name], items: [{ title, url | text, note?, category?, interval?: { n, unit } | null, startDate?: 'YYYY-MM-DD' }] }
// Visit history (logs, legacy click/manual stamps), id and createdAt carry over from existing
// checkers whose URL matches. -> { categories, sites }
export function applySeed(seed, existing = [], now = Date.now(), makeId = uid) {
  const items = seed && Array.isArray(seed.items) ? seed.items : [];
  let cats = normalizeCategories([]);
  const idForName = (raw) => {
    const name = cleanName(raw);
    if (!name || name.toLowerCase() === DEFAULT_CATEGORY.name.toLowerCase()) return DEFAULT_CATEGORY_ID;
    const hit = findByName(cats, name);
    if (hit) return hit.id;
    let id = 'cat-' + slug(name);
    while (cats.some((c) => c.id === id)) id += '-';
    cats.push({ id, name });
    return id;
  };
  for (const name of Array.isArray(seed && seed.categories) ? seed.categories : []) idForName(name);

  const byUrl = new Map();
  for (const s of existing) {
    const k = urlKey(s.md || s.url || s.text);
    if (k && !byUrl.has(k)) byUrl.set(k, s);
  }
  const used = new Set();
  const sites = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    // Markdown source: an explicit kind/md field, or a target that is a private .md file name.
    const md = it.kind === 'md' || it.md ? normalizeMdFile(it.md || it.url || it.text) : normalizeMdFile(it.url);
    if ((it.kind === 'md' || it.md || md) && !md) continue;
    const c = md ? { ok: true, kind: 'md' } : classifyTarget(it.url || it.text);
    if (!c.ok) continue;
    const rec = {
      title: cleanName(it.title) || '',
      kind: c.kind,
      categoryId: idForName(it.category),
      interval: normalizeInterval(it),
    };
    if (md) { rec.kind = 'md'; rec.md = md; }
    else if (c.kind === 'text') rec.text = c.text; else rec.url = c.href;
    if (it.note && String(it.note).trim()) rec.note = String(it.note).trim();
    const startDate = normalizeStartDate(it.startDate);
    if (startDate) rec.startDate = startDate;
    const k = urlKey(rec.md || rec.url || rec.text);
    const match = byUrl.get(k);
    if (match && !used.has(match.id)) {
      used.add(match.id);
      rec.id = match.id;
      rec.createdAt = Number.isFinite(match.createdAt) ? match.createdAt : now;
      if (Array.isArray(match.logs)) rec.logs = match.logs;
      if (typeof match.lastClickAt === 'number') rec.lastClickAt = match.lastClickAt;
      if (typeof match.lastManualAt === 'number') rec.lastManualAt = match.lastManualAt;
      if (match.doneRollback) rec.doneRollback = match.doneRollback;
    } else {
      rec.id = makeId();
      rec.createdAt = now;
    }
    sites.push(rec);
  }
  return { categories: cats, sites };
}

// Collapsed category headings: a list of category ids in the 'sites.collapsed' setting.
// Categories not listed are expanded (the default).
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
