// Dashboard shell: renders module cards from the layout and owns per-module
// loading / error states. Modules render their own empty states.
import { h, button, icon } from './dom.js';
import { visibleItems } from './lib/layout.js';

const ICONS = {
  search: 'search', sites: 'history', links: 'link', notes: 'note', flashcards: 'layers',
  weather: 'sun', stocks: 'trending', news: 'news', learning: 'book', habits: 'target',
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
    if (!quiet) {
      card.dataset.state = 'loading';
      body.replaceChildren(skeleton());
    }
    const ctx = makeCtx(mod, {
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
    }
  }

  function render(layout, { customizing = false, onCustomize = null, featured = 0 } = {}) {
    grid.replaceChildren();
    cards.clear();
    const items = visibleItems(layout);
    items.forEach((item, i) => {
      const mod = byId.get(item.id);
      if (!mod) return;
      const headId = 'card-title-' + mod.id;
      const card = h('section', { class: 'card' + (item.wide ? ' wide' : ''), dataset: { module: mod.id }, style: `--i:${i}`, 'aria-labelledby': headId },
        h('header', { class: 'card-head' },
          h('span', { class: 'card-icon' }, icon(mod.icon || ICONS[mod.id] || 'info')),
          // Optional mod.onTitleClick({ refresh }): the title becomes a button (e.g. Flashcards → back to all decks).
          h('h2', { id: headId }, mod.onTitleClick
            ? h('button', {
              type: 'button', class: 'card-title-btn', title: mod.titleClickLabel || null,
              onclick: () => mod.onTitleClick({ refresh: () => mount(card, mod, { quiet: true }) }),
            }, mod.title)
            : mod.title),
          h('div', { class: 'card-tools' }),
          customizing && onCustomize ? onCustomize(item, i, items.length) : null),
        h('div', { class: 'card-body' }));
      grid.append(card);
      cards.set(mod.id, card);
      mount(card, mod);
    });
    applyFeatured(grid, featured);
  }

  return { render, refresh: (id) => cards.has(id) && mount(cards.get(id), byId.get(id), { quiet: true }), cards };
}
