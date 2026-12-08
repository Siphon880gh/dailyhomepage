// Note organizing helpers: tags, folders, search, sort.

export function parseTags(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    const t = m[2].toLowerCase();
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

export function splitTags(input) {
  return [...new Set(String(input || '').split(/[,\s]+/).map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))];
}

export function filterNotes(notes, { query = '', folder = '', tag = '' } = {}) {
  const q = query.trim().toLowerCase();
  return notes.filter((n) => {
    if (folder && (n.folder || '') !== folder) return false;
    if (tag && !(n.tags || []).includes(tag)) return false;
    if (!q) return true;
    return [n.title, n.body, (n.tags || []).join(' '), n.folder].some((v) => String(v || '').toLowerCase().includes(q));
  });
}

export function sortNotes(notes) {
  return [...notes].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export const collectFolders = (notes) => [...new Set(notes.map((n) => n.folder).filter(Boolean))].sort();
export const collectTags = (notes) => [...new Set(notes.flatMap((n) => n.tags || []))].sort();
