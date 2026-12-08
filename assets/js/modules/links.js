import { h, emptyState, button } from '../dom.js';
import { normalizeLink, groupLinks } from '../lib/links.js';
import { uid } from '../lib/util.js';

function linkForm(initial, onSave, onCancel) {
  const label = h('input', { type: 'text', name: 'label', placeholder: 'Label', value: initial.label || '' });
  const href = h('input', { type: 'text', name: 'href', placeholder: 'URL or path (e.g. ../my-app/)', value: initial.href || '', required: true });
  const group = h('input', { type: 'text', name: 'group', placeholder: 'Group (optional)', value: initial.group || '' });
  const kind = h('select', { name: 'kind' },
    h('option', { value: 'auto' }, 'Auto-detect'),
    h('option', { value: 'internal' }, 'Internal app'),
    h('option', { value: 'external' }, 'External web'));
  kind.value = initial.kind || 'auto';
  return h('form', { class: 'form', onsubmit: (e) => {
    e.preventDefault();
    if (!href.value.trim()) return;
    onSave({ label: label.value, href: href.value, group: group.value, kind: kind.value === 'auto' ? undefined : kind.value });
  } }, label, href, h('div', { class: 'row' }, group, kind),
  h('div', { class: 'row' }, h('button', { type: 'submit', class: 'btn primary' }, 'Save'), button('Cancel', onCancel)));
}

export default {
  id: 'links',
  title: 'Links',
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
        el.append(emptyState('No links yet. Add internal app links or web links.', button('Add link', () => { editing = 'new'; draw(); }, 'btn primary')));
        return;
      }
      for (const [group, items] of groupLinks(links)) {
        el.append(h('div', { class: 'link-group' }, h('h3', {}, group), h('ul', { class: 'list' }, items.map((l) => editing === l.id
          ? h('li', {}, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
          : h('li', { dataset: { kind: l.kind } },
            h('span', { class: 'badge ' + l.kind }, l.kind === 'internal' ? 'app' : 'web'),
            h('a', { class: 'grow', href: l.href, ...(l.kind === 'external' ? { target: '_blank', rel: 'noopener' } : {}) }, l.label),
            button('Edit', () => { editing = l.id; draw(); }, 'btn link small'),
            button('✕', async () => { await ctx.db.delete('links', l.id); ctx.refresh(); }, 'btn link small danger'))))));
      }
    }
    ctx.setTools(button('+ Add', () => { editing = 'new'; draw(); }, 'btn small'));
    draw();
  },
};
