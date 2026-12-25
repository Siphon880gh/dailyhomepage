// Dashboard shell: renders module cards from the layout and owns per-module
// loading / error states. Modules render their own empty states.
import { h, button, iconButton, icon, infoButton } from './dom.js';

import { visibleItems } from './lib/layout.js';
const ICONS = {
  search: 'search', sites: 'history', links: 'link', notes: 'note', flashcards: 'layers',
  weather: 'sun', stocks: 'trending', news: 'news', learning: 'book', habits: 'target', calendar: 'clock',
};

function skeleton() {
  return h('div', { class: 'state-loading', role: 'status' },
    h('span', { class: 'sr-only' }, 'Loading…'),
    h('span', { class: 'skel', style: '--w:82%' }), h('span', { class: 'skel', style: '--w:64%' }), h('span', { class: 'skel', style: '--w:73%' }));
}

// Featured cards: the first `count` cards in grid order (the search bar excluded) render larger.
// Position-based, so dragging a card into the first slots features it.
export function applyFeatured(grid, count) {
  let n = 0;
  for (const card of grid.querySelectorAll(':scope > .card')) {
    const on = card.dataset.module !== 'search' && n++ < count;
    card.classList.toggle('featured', on);
  }
}

export function createShell({ grid, modules, makeCtx }) {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const cards = new Map();

  async function mount(card, mod, { quiet = false } = {}) {
    const body = card.querySelector('.card-body');
    const tools = card.querySelector('.card-tools');
    const token = Symbol('render');
    card._token = token;
    card._rendering = true;
    if (!quiet) {
      card.dataset.state = 'loading';
      body.replaceChildren(skeleton());
    }
    const ctx = makeCtx(mod, {
      expanded: card.dataset.expanded === 'true',
      refresh: () => mount(card, mod, { quiet: true }),
      reload: () => mount(card, mod),
      setTools: (...els) => tools.replaceChildren(...els),
    });
    try {
      const frag = document.createElement('div');
      frag.className = 'card-inner';
      await mod.render(frag, ctx);
      if (card._token !== token) return;
      body.replaceChildren(frag);
      card.dataset.state = 'ready';
    } catch (err) {
      if (card._token !== token) return;
      card.dataset.state = 'error';
      body.replaceChildren(h('div', { class: 'state-error', role: 'alert' },
        icon('alert'),
        h('div', { class: 'state-error-body' },
          h('p', {}, `Couldn't load ${mod.title.toLowerCase()}: ` + (err && err.message ? err.message : String(err))),
          button('Retry', () => mount(card, mod), 'btn small', 'refresh'))));
    } finally {
      if (card._token === token) card._rendering = false;
    }
  }

  const expandInfo = new Map();

  function syncExpandButton(card, id, expanded) {
    const btn = card.querySelector(':scope > .card-head > .expand-toggle');
    if (!btn) return;
    const title = expandInfo.get(id) || id;
    const label = expanded ? `Collapse ${title}` : `Expand ${title} to full row`;
    btn.replaceChildren(icon(expanded ? 'collapse' : 'expand'));
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', String(expanded));
  }

  // Expand/collapse one card in place (no full re-render): toggle class, update the
  // button, and re-render just that module so it can switch to its expanded layout.
  function setExpanded(id, expanded) {
    const card = cards.get(id);
    if (!card) return;
    card.classList.toggle('expanded', expanded);
    card.dataset.expanded = String(expanded);
    syncExpandButton(card, id, expanded);
    mount(card, byId.get(id), { quiet: true });
  }

  function render(layout, { customizing = false, onCustomize = null, featured = 0, onToggleExpand = null } = {}) {
    grid.replaceChildren();
    cards.clear();
    const items = visibleItems(layout);
    items.forEach((item, i) => {
      const mod = byId.get(item.id);
      if (!mod) return;
      expandInfo.set(mod.id, mod.title);
      const headId = 'card-title-' + mod.id;
      const card = h('section', { class: 'card' + (item.wide ? ' wide' : '') + (item.expanded ? ' expanded' : ''), dataset: { module: mod.id, expanded: String(!!item.expanded) }, style: `--i:${i}`, 'aria-labelledby': headId },
        h('header', { class: 'card-head' },
          h('span', { class: 'card-icon' }, icon(mod.icon || ICONS[mod.id] || 'info')),
          // Optional mod.onTitleClick({ refresh }): the title becomes a button (e.g. Flashcards → back to all decks).
          h('h2', { id: headId }, mod.onTitleClick
            ? h('button', {
              type: 'button', class: 'card-title-btn', title: mod.titleClickLabel || null,
              onclick: () => mod.onTitleClick({ refresh: () => mount(card, mod, { quiet: true }) }),
            }, mod.title)
            : mod.title),
          // Optional mod.headerInfo { label, text }: an (i) button right after the title that opens an explanation.
          mod.headerInfo ? infoButton(mod.headerInfo.label, mod.headerInfo.text, 'adhd-info card-info', 'adhd-popover') : null,
          // Optional mod.headerLink { href, label, title }: an external-link icon right after the title that opens href in a new tab.
          mod.headerLink ? h('a', {
            class: 'btn icon-btn card-title-link', href: mod.headerLink.href, target: '_blank', rel: 'noopener noreferrer',
            'aria-label': mod.headerLink.label, title: mod.headerLink.title || mod.headerLink.label,
          }, icon('external')) : null,
          h('div', { class: 'card-tools' }),
          // Expand to full row / collapse: in Customize for every card (except Search); outside it
          // only for modules with a distinct expanded view (mod.hasExpandedView, e.g. Weather, Calendar).
          onToggleExpand && mod.id !== 'search' && (customizing || mod.hasExpandedView) ? iconButton(item.expanded ? 'collapse' : 'expand',
            item.expanded ? `Collapse ${mod.title}` : `Expand ${mod.title} to full row`,
            () => onToggleExpand(item.id), 'expand-toggle', { 'aria-pressed': String(!!item.expanded), 'data-action': 'expand' }) : null,
          customizing && onCustomize ? onCustomize(item, i, items.length) : null),
        h('div', { class: 'card-body' }));
      grid.append(card);
      cards.set(mod.id, card);
      mount(card, mod);
    });
    applyFeatured(grid, featured);
  }

  return { render, setExpanded, refresh: (id) => cards.has(id) && mount(cards.get(id), byId.get(id), { quiet: true }), cards };
}
