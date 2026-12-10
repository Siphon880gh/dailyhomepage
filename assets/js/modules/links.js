import { h, emptyState, button, iconButton, field, icon } from '../dom.js';
import { normalizeLink, groupLinks } from '../lib/links.js';
import { uid } from '../lib/util.js';

function linkForm(initial, onSave, onCancel) {
  const label = h('input', { type: 'text', name: 'label', placeholder: 'GitHub', value: initial.label || '' });
  const href = h('input', { type: 'text', name: 'href', placeholder: 'https://… or ../my-app/', value: initial.href || '', required: true });
  const group = h('input', { type: 'text', name: 'group', placeholder: 'Optional', value: initial.group || '' });
  const kind = h('select', { name: 'kind' },
    h('option', { value: 'auto' }, 'Detect automatically'),
    h('option', { value: 'internal' }, 'My app'),
    h('option', { value: 'external' }, 'Website'));
  kind.value = initial.kind || 'auto';
  return h('form', { class: 'form', onsubmit: (e) => {
    e.preventDefault();
    if (!href.value.trim()) { href.focus(); return; }
    onSave({ label: label.value, href: href.value, group: group.value, kind: kind.value === 'auto' ? undefined : kind.value });
  } },
  field('Name', label),
  field('Address', href),
  h('div', { class: 'form-grid' }, field('Group', group), field('Type', kind)),
  h('div', { class: 'row form-actions' }, h('button', { type: 'submit', class: 'btn primary small' }, initial.id ? 'Save link' : 'Add link'), button('Cancel', onCancel, 'btn small link')));
}

export default {
  id: 'links',
  title: 'Quick Links',
  async render(el, ctx) {
    const links = await ctx.db.getAll('links');
    let editing = null; // null | 'new' | id
    const host = location.hostname;

    const save = async (base, values) => {
      const link = normalizeLink({ ...base, ...values, kind: values.kind }, host);
      await ctx.db.put('links', link);
      ctx.refresh();
    };

    function draw() {
      el.replaceChildren();
      if (editing === 'new') {
        el.append(linkForm({}, (v) => save({ id: uid(), order: links.length, createdAt: Date.now() }, v), () => { editing = null; draw(); }));
      }
      if (!links.length && editing !== 'new') {
        el.append(emptyState('Keep your local apps and favorite sites one click away.', 'link', button('Add link', () => { editing = 'new'; draw(); }, 'btn primary small', 'plus')));
        return;
      }
      for (const [group, items] of groupLinks(links)) {
        el.append(h('div', { class: 'link-group' }, h('h3', { class: 'group-title' }, group), h('ul', { class: 'list' }, items.map((l) => editing === l.id
          ? h('li', { class: 'editing' }, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
          : h('li', { class: 'link-row', dataset: { kind: l.kind } },
            h('span', { class: 'link-kind ' + l.kind, title: l.kind === 'internal' ? 'My app' : 'Website' }, icon(l.kind === 'internal' ? 'app' : 'globe')),
            h('a', { class: 'grow link-label', href: l.href, ...(l.kind === 'external' ? { target: '_blank', rel: 'noopener' } : {}) },
              h('span', {}, l.label), l.kind === 'external' ? icon('external', 'link-ext') : null),
            h('div', { class: 'row-actions' },
              iconButton('pencil', 'Edit ' + l.label, () => { editing = l.id; draw(); }, 'small'),
              iconButton('trash', 'Delete ' + l.label, async () => { await ctx.db.delete('links', l.id); ctx.refresh(); }, 'small danger')))))));
      }
    }
    ctx.setTools(iconButton('plus', 'Add link', () => { editing = 'new'; draw(); }));
    draw();
  },
};
