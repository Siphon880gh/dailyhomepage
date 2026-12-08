// Dashboard shell: renders module cards from the layout and owns per-module
// loading / error states. Modules render their own empty states.
import { h, button } from './dom.js';
import { visibleItems } from './lib/layout.js';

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
      body.replaceChildren(h('div', { class: 'state-loading' }, h('span', { class: 'spinner' }), 'Loading…'));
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
      body.replaceChildren(h('div', { class: 'state-error' },
        h('p', {}, 'Something went wrong: ' + (err && err.message ? err.message : String(err))),
        button('Retry', () => mount(card, mod))));
    }
  }

  function render(layout, { customizing = false, onCustomize = null } = {}) {
    grid.replaceChildren();
    cards.clear();
    for (const item of visibleItems(layout)) {
      const mod = byId.get(item.id);
      if (!mod) continue;
      const card = h('section', { class: 'card' + (item.wide ? ' wide' : ''), dataset: { module: mod.id } },
        h('header', { class: 'card-head' },
          h('h2', {}, mod.title),
          h('div', { class: 'card-tools' }),
          customizing && onCustomize ? onCustomize(item) : null),
        h('div', { class: 'card-body' }));
      grid.append(card);
      cards.set(mod.id, card);
      mount(card, mod);
    }
  }

  return { render, refresh: (id) => cards.has(id) && mount(cards.get(id), byId.get(id), { quiet: true }), cards };
}
