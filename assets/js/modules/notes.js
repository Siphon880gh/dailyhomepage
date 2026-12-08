import { h, emptyState, button } from '../dom.js';
import { uid } from '../lib/util.js';

export default {
  id: 'notes',
  title: 'Notes',
  async render(el, ctx) {
    const notes = (await ctx.db.getAll('notes')).sort((a, b) => b.updatedAt - a.updatedAt);
    let editing = null;

    const quick = h('textarea', { name: 'quick-note', rows: '2', placeholder: 'Quick note… (first line = title)' });
    const add = async () => {
      const text = quick.value.trim();
      if (!text) return;
      const [first, ...rest] = text.split('\n');
      const now = Date.now();
      await ctx.db.put('notes', { id: uid(), title: first.trim(), body: rest.join('\n').trim(), tags: [], folder: '', pinned: false, createdAt: now, updatedAt: now });
      ctx.refresh();
    };
    quick.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(); });

    function editor(n) {
      const title = h('input', { type: 'text', name: 'title', value: n.title });
      const body = h('textarea', { name: 'body', rows: '4' }, n.body);
      return h('form', { class: 'form', onsubmit: async (e) => {
        e.preventDefault();
        await ctx.db.put('notes', { ...n, title: title.value.trim() || 'Untitled', body: body.value, updatedAt: Date.now() });
        ctx.refresh();
      } }, title, body, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), button('Cancel', () => { editing = null; draw(); })));
    }

    function draw() {
      el.replaceChildren(h('div', { class: 'quick-add' }, quick, h('div', { class: 'row' }, button('Add note', add, 'btn primary small quick-add-btn'), h('span', { class: 'muted small' }, '⌘↵ to add'))));
      if (!notes.length) { el.append(emptyState('No notes yet. Capture a thought above.')); return; }
      el.append(h('ul', { class: 'list notes-list' }, notes.map((n) => editing === n.id ? h('li', {}, editor(n)) :
        h('li', { class: 'note', dataset: { id: n.id } },
          h('div', { class: 'grow' }, h('strong', {}, n.title), n.body ? h('div', { class: 'small muted note-body' }, n.body.slice(0, 160)) : null),
          button('Edit', () => { editing = n.id; draw(); }, 'btn link small'),
          button('✕', async () => { await ctx.db.delete('notes', n.id); ctx.refresh(); }, 'btn link small danger')))));
    }
    draw();
  },
};
