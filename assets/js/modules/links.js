import { h, emptyState, button, iconButton, field, icon, settingsToggle, segmented } from '../dom.js';
import {
  normalizeLink, groupLinks, normalizeView, normalizeCollapsed, isCollapsed, toggleCollapsed,
  normalizeGroupOrder, moveLinkInGroup, moveGroup,
} from '../lib/links.js';
import { uid } from '../lib/util.js';

const VIEW_KEY = 'links.view';
const COLLAPSED_KEY = 'links.collapsed';
const GROUP_ORDER_KEY = 'links.groupOrder';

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
  return { href: l.href, target: '_blank', rel: 'noopener' };
}

export default {
  id: 'links',
  title: 'Quick Links',
  async render(el, ctx) {
    let links = await ctx.db.getAll('links');
    let editing = null; // null | 'new' | id
    let view = normalizeView(await ctx.db.getSetting(VIEW_KEY, 'list'));
    let collapsed = normalizeCollapsed(await ctx.db.getSetting(COLLAPSED_KEY, []));
    let groupOrder = normalizeGroupOrder(await ctx.db.getSetting(GROUP_ORDER_KEY, []));
    let rearranging = false;
    let orderSaving = false;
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

    function orderControls(key, name, index, count, onMove) {
      return h('span', { class: 'order-controls' }, ...[-1, 1].map((direction) => iconButton(
        direction === -1 ? 'arrowUp' : 'arrowDown',
        `Move ${name} ${direction === -1 ? 'up' : 'down'}`,
        () => onMove(direction), 'small', {
          disabled: orderSaving || (direction === -1 ? index === 0 : index === count - 1),
          dataset: { orderKey: key, direction: String(direction) },
        })));
    }

    function restoreOrderFocus(focusKey, direction) {
      const buttons = [...el.querySelectorAll('.order-controls button')].filter((b) => b.dataset.orderKey === focusKey && !b.disabled);
      (buttons.find((b) => b.dataset.direction === String(direction)) || buttons[0] || rearrangeBtn)?.focus({ preventScroll: true });
    }

    async function freezeGroupOrder() {
      const current = groupLinks(links, groupOrder).map(([g]) => g);
      if (groupOrder.join() === current.join()) return;
      await ctx.db.setSetting(GROUP_ORDER_KEY, current);
      groupOrder = current;
    }

    async function saveLinkMove(group, id, direction) {
      if (orderSaving) return;
      const updated = moveLinkInGroup(links, groupOrder, group, id, direction);
      if (!updated.length) return;
      orderSaving = true;
      draw();
      try {
        await freezeGroupOrder();
        for (const link of updated) await ctx.db.put('links', link);
        const byId = new Map(updated.map((l) => [l.id, l]));
        links = links.map((l) => byId.get(l.id) || l);
      } finally {
        orderSaving = false;
        draw();
        restoreOrderFocus('link:' + id, direction);
      }
    }

    async function saveGroupMove(name, direction) {
      if (orderSaving) return;
      const next = moveGroup(links, groupOrder, name, direction);
      if (next.join() === groupLinks(links, groupOrder).map(([g]) => g).join()) return;
      orderSaving = true;
      draw();
      try {
        await ctx.db.setSetting(GROUP_ORDER_KEY, next);
        groupOrder = next;
      } finally {
        orderSaving = false;
        draw();
        restoreOrderFocus('group:' + name, direction);
      }
    }

    const listItem = (l, group, index, count) => editing === l.id
      ? h('li', { class: 'editing' }, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
      : h('li', { class: 'link-row', dataset: { kind: l.kind, id: l.id } },
        rearranging ? orderControls('link:' + l.id, l.label, index, count, (direction) => saveLinkMove(group, l.id, direction)) : null,
        h('span', { class: 'link-kind ' + l.kind, title: l.kind === 'internal' ? 'My app' : 'Website' }, icon(l.kind === 'internal' ? 'app' : 'globe')),
        h('a', { class: 'grow link-label', ...linkAttrs(l) },
          h('span', {}, l.label), l.kind === 'external' ? icon('external', 'link-ext') : null),
        actions(l));

    const cardItem = (l, group, index, count) => editing === l.id
      ? h('li', { class: 'editing' }, linkForm(l, (v) => save(l, v), () => { editing = null; draw(); }))
      : h('li', { class: 'link-card', dataset: { kind: l.kind, id: l.id } },
        h('a', { class: 'link-card-main', ...linkAttrs(l) },
          h('span', { class: 'link-kind ' + l.kind, title: l.kind === 'internal' ? 'My app' : 'Website' }, icon(l.kind === 'internal' ? 'app' : 'globe')),
          h('span', { class: 'link-card-label' },
            h('span', {}, l.label), l.kind === 'external' ? icon('external', 'link-ext') : null)),
        rearranging ? orderControls('link:' + l.id, l.label, index, count, (direction) => saveLinkMove(group, l.id, direction)) : null,
        actions(l));

    function draw() {
      const optionsOpen = !options.hidden;
      el.replaceChildren();
      el.classList.toggle('is-rearranging', rearranging);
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
      rearrangeBtn.classList.toggle('is-on', rearranging);
      rearrangeBtn.setAttribute('aria-pressed', String(rearranging));
      rearrangeBtn.setAttribute('aria-label', rearranging ? 'Done rearranging' : 'Rearrange links and sections');
      rearrangeBtn.title = rearrangeBtn.getAttribute('aria-label');

      if (editing === 'new') {
        el.append(linkForm({}, (v) => save({ id: uid(), order: links.length, createdAt: Date.now() }, v), () => { editing = null; draw(); }));
      }
      if (!links.length && editing !== 'new') {
        el.append(emptyState('Keep your local apps and favorite sites one click away.', 'link', button('Add link', () => { editing = 'new'; draw(); }, 'btn primary small', 'plus')));
        return;
      }
      if (rearranging) {
        el.append(h('p', { class: 'meta links-rearrange-hint' }, 'Use the arrows to arrange sections and the links in each section. Changes save automatically.'));
      }
      const grouped = groupLinks(links, groupOrder);
      grouped.forEach(([group, items], i) => {
        const headingId = 'links-group-' + i;
        const editingHere = items.some((l) => l.id === editing);
        const isShut = !editingHere && isCollapsed(collapsed, group);
        const item = view === 'cards' ? cardItem : listItem;
        const body = h('ul', {
          class: view === 'cards' ? 'link-cards' : 'list',
          id: headingId + '-body',
          hidden: isShut,
        }, items.map((l, index) => item(l, group, index, items.length)));
        el.append(h('section', {
          class: 'link-group' + (isShut ? ' is-collapsed' : ''),
          dataset: { group },
        },
        h('h3', { class: 'link-group-heading', id: headingId },
          h('div', { class: 'link-group-bar' },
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
              h('span', { class: 'link-group-count', title: items.length + (items.length === 1 ? ' link' : ' links') }, String(items.length)))),
            rearranging ? orderControls('group:' + group, group + ' section', i, grouped.length, (direction) => saveGroupMove(group, direction)) : null)),
        body));
      });
    }
    const rearrangeBtn = iconButton('grip', 'Rearrange links and sections', () => {
      rearranging = !rearranging;
      if (rearranging) editing = null;
      draw();
    }, 'links-rearrange-btn', { 'aria-pressed': 'false' });
    ctx.setTools(
      settingsToggle(options, 'Quick Links options'),
      rearrangeBtn,
      iconButton('plus', 'Add link', () => { editing = 'new'; draw(); }));
    draw();
  },
};
