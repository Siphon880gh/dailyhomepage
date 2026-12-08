import { h, icon } from '../dom.js';
import { buildGoogleUrl } from '../lib/search.js';

// "/" anywhere outside a text field jumps to the search box (registered once).
let slashBound = false;

export default {
  id: 'search',
  title: 'Google search',
  defaultWide: true,
  async render(el) {
    const input = h('input', { type: 'search', name: 'q', class: 'grow search-input', placeholder: 'Search Google', autocomplete: 'off', 'aria-label': 'Search Google', enterkeyhint: 'search' });
    const form = h('form', { class: 'search-form', id: 'search-form', role: 'search', onsubmit: (e) => {
      e.preventDefault();
      const url = buildGoogleUrl(input.value);
      if (!url) { input.focus(); return; }
      window.open(url, '_blank', 'noopener');
      input.value = '';
    } },
    h('span', { class: 'search-icon' }, icon('search')),
    input,
    h('kbd', { class: 'search-kbd', title: 'Press / to search' }, '/'),
    h('button', { type: 'submit', class: 'btn primary search-submit' }, 'Search'));
    el.append(form);
    if (!slashBound) {
      slashBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        const q = document.querySelector('#search-form input[name="q"]');
        if (q) { e.preventDefault(); q.focus(); }
      });
    }
    setTimeout(() => input.focus(), 0);
  },
};
