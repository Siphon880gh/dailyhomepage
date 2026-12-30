import { h, emptyState, button, iconButton, field, icon, settingsToggle, segmented } from '../dom.js';
import {
  normalizeLink, groupLinks, normalizeView, normalizeCollapsed, isCollapsed, toggleCollapsed,
} from '../lib/links.js';
import { uid } from '../lib/util.js';

const VIEW_KEY = 'links.view';
const COLLAPSED_KEY = 'links.collapsed';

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

function linkAttrs(l) {
  return { href: l.href, ...(l.kind === 'external' ? { target: '_blank', rel: 'noopener' } : {}) };
}

export default {
  id: 'links',
  title: 'Quick Links',
  async render(el, ctx) {
    const links = await ctx.db.getAll('links');
    let editing = null; // null | 'new' | id
    let view = normalizeView(await ctx.db.getSetting(VIEW_KEY, 'list'));
    let collapsed = normalizeCollapsed(await ctx.db.getSetting(COLLAPSED_KEY, []));
    const host = location.hostname;
    const options = h('div', { class: 'settings-panel links-options', hidden: true });

    const save = async (base, values) => {
      const link = normalizeLink({ ...base, ...values, kind: values.kind }, host);
      await ctx.db.put('links', link);
      ctx.refresh();
    };

    const actions = (l) => h('div', { class: 'row-actions' },
      iconButton('pencil', 'Edit ' + l.label, () => { editing = l.id; draw(); }, 'small'),
      iconButton('trash', 'Delete ' + l.label, async () => { await ctx.db.delete('links', l.id); ctx.refresh(); }, 'small danger'));

    const listItem = (l) => editing === l.id
      ? h('li', { class: 'editing' }, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
      : h('li', { class: 'link-row', dataset: { kind: l.kind } },
        h('span', { class: 'link-kind ' + l.kind, title: l.kind === 'internal' ? 'My app' : 'Website' }, icon(l.kind === 'internal' ? 'app' : 'globe')),
        h('a', { class: 'grow link-label', ...linkAttrs(l) },
          h('span', {}, l.label), l.kind === 'external' ? icon('external', 'link-ext') : null),
        actions(l));

    const cardItem = (l) => editing === l.id
      ? h('li', { class: 'editing' }, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
      : h('li', { class: 'link-card', dataset: { kind: l.kind } },
        h('a', { class: 'link-card-main', ...linkAttrs(l) },
          h('span', { class: 'link-kind ' + l.kind, title: l.kind === 'internal' ? 'My app' : 'Website' }, icon(l.kind === 'internal' ? 'app' : 'globe')),
          h('span', { class: 'link-card-label' },
            h('span', {}, l.label), l.kind === 'external' ? icon('external', 'link-ext') : null)),
        actions(l));

    function draw() {
      const optionsOpen = !options.hidden;
      el.replaceChildren();
      options.replaceChildren(segmented('View', [
        { value: 'list', label: 'List', title: 'Show links as a list' },
        { value: 'cards', label: 'Cards', title: 'Show each link as a card' },
      ], view, async (v) => {
        view = normalizeView(v);
        await ctx.db.setSetting(VIEW_KEY, view);
        draw();
      }));
      options.hidden = !optionsOpen;
      el.append(options);

      if (editing === 'new') {
        el.append(linkForm({}, (v) => save({ id: uid(), order: links.length, createdAt: Date.now() }, v), () => { editing = null; draw(); }));
      }
      if (!links.length && editing !== 'new') {
        el.append(emptyState('Keep your local apps and favorite sites one click away.', 'link', button('Add link', () => { editing = 'new'; draw(); }, 'btn primary small', 'plus')));
        return;
      }
      groupLinks(links).forEach(([group, items], i) => {
        const headingId = 'links-group-' + i;
        const editingHere = items.some((l) => l.id === editing);
        const isShut = !editingHere && isCollapsed(collapsed, group);
        const body = h('ul', {
          class: view === 'cards' ? 'link-cards' : 'list',
          id: headingId + '-body',
          hidden: isShut,
        }, items.map(view === 'cards' ? cardItem : listItem));
        el.append(h('section', {
          class: 'link-group' + (isShut ? ' is-collapsed' : ''),
          dataset: { group },
        },
        h('h3', { class: 'link-group-heading', id: headingId },
          h('button', {
            type: 'button', class: 'link-group-btn', 'aria-expanded': String(!isShut), 'aria-controls': headingId + '-body',
            onclick: async () => {
              collapsed = toggleCollapsed(collapsed, group);
              await ctx.db.setSetting(COLLAPSED_KEY, collapsed);
              draw();
            },
          },
          h('span', { class: 'link-group-label' },
            icon('chevronDown', 'link-group-chevron'),
            h('span', { class: 'link-group-name' }, group),
            h('span', { class: 'link-group-count', title: items.length + (items.length === 1 ? ' link' : ' links') }, String(items.length))))),
        body));
      });
    }
    ctx.setTools(
      settingsToggle(options, 'Quick Links options'),
      iconButton('plus', 'Add link', () => { editing = 'new'; draw(); }));
    draw();
  },
};
