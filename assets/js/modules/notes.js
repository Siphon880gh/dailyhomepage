import { h, emptyState, button } from '../dom.js';
import { uid } from '../lib/util.js';
import { parseTags, splitTags, filterNotes, sortNotes, collectFolders, collectTags } from '../lib/notes.js';

// Filter state survives module re-renders within the session.
const view = { query: '', folder: '', tag: '' };

export default {
  id: 'notes',
  title: 'Notes',
  async render(el, ctx) {
    const notes = await ctx.db.getAll('notes');
    let editing = null;

    const quick = h('textarea', { name: 'quick-note', rows: '2', placeholder: 'Quick note… first line = title, #tags organize it' });
    const add = async () => {
      const text = quick.value.trim();
      if (!text) return;
      const [first, ...rest] = text.split('\n');
      const now = Date.now();
      await ctx.db.put('notes', { id: uid(), title: first.trim(), body: rest.join('\n').trim(), tags: parseTags(text), folder: view.folder, pinned: false, createdAt: now, updatedAt: now });
      ctx.refresh();
    };
    quick.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(); });

    const save = async (n, patch) => { await ctx.db.put('notes', { ...n, ...patch, updatedAt: Date.now() }); ctx.refresh(); };

    function editor(n) {
      const title = h('input', { type: 'text', name: 'title', value: n.title });
      const body = h('textarea', { name: 'body', rows: '4' }, n.body);
      const folder = h('input', { type: 'text', name: 'folder', placeholder: 'Folder', value: n.folder || '', list: 'note-folders' });
      const tags = h('input', { type: 'text', name: 'tags', placeholder: 'tags, comma separated', value: (n.tags || []).join(', '), class: 'grow' });
      return h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        save(n, { title: title.value.trim() || 'Untitled', body: body.value, folder: folder.value.trim(), tags: [...new Set([...splitTags(tags.value), ...parseTags(title.value + ' ' + body.value)])] });
      } }, title, body, h('div', { class: 'row' }, folder, tags),
      h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), button('Cancel', () => { editing = null; draw(); })));
    }

    function toolbar() {
      const folders = collectFolders(notes);
      const tags = collectTags(notes);
      const search = h('input', { type: 'search', name: 'note-search', class: 'grow', placeholder: 'Search notes', value: view.query });
      search.addEventListener('input', () => { view.query = search.value; drawList(); });
      const folderSel = h('select', { name: 'note-folder', onchange: (e) => { view.folder = e.target.value; draw(); } },
        h('option', { value: '' }, 'All folders'), folders.map((f) => h('option', { value: f }, f)));
      folderSel.value = view.folder;
      return h('div', { class: 'notes-tools' },
        h('div', { class: 'row' }, search, folderSel),
        tags.length ? h('div', { class: 'row tag-chips' }, tags.map((t) =>
          h('button', { type: 'button', class: 'chip' + (view.tag === t ? ' active' : ''), dataset: { tag: t }, onclick: () => { view.tag = view.tag === t ? '' : t; draw(); } }, '#' + t))) : null,
        h('datalist', { id: 'note-folders' }, folders.map((f) => h('option', { value: f }))));
    }

    const listEl = h('ul', { class: 'list notes-list' });
    function drawList() {
      const shown = sortNotes(filterNotes(notes, view));
      listEl.replaceChildren(...(shown.length ? shown : []).map((n) => editing === n.id ? h('li', {}, editor(n)) :
        h('li', { class: 'note' + (n.pinned ? ' pinned' : ''), dataset: { id: n.id } },
          button(n.pinned ? '★' : '☆', () => save(n, { pinned: !n.pinned }), 'btn link small pin-btn'),
          h('div', { class: 'grow' }, h('strong', {}, n.title),
            n.body ? h('div', { class: 'small muted note-body' }, n.body.slice(0, 160)) : null,
            h('div', { class: 'small muted' }, n.folder ? '📁 ' + n.folder + ' ' : '', (n.tags || []).map((t) => '#' + t).join(' '))),
          button('Edit', () => { editing = n.id; drawList(); }, 'btn link small'),
          button('✕', async () => { await ctx.db.delete('notes', n.id); ctx.refresh(); }, 'btn link small danger'))));
      if (!shown.length && notes.length) listEl.append(h('li', { class: 'muted' }, 'No notes match these filters.'));
    }

    function draw() {
      el.replaceChildren(h('div', { class: 'quick-add' }, quick, h('div', { class: 'row' }, button('Add note', add, 'btn primary small quick-add-btn'), h('span', { class: 'muted small' }, '⌘↵ to add'))));
      if (!notes.length) { el.append(emptyState('No notes yet. Capture a thought above.')); return; }
      el.append(toolbar(), listEl);
      drawList();
    }
    draw();
  },
};
