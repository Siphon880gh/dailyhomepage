import { h } from '../dom.js';
import { buildGoogleUrl } from '../lib/search.js';

export default {
  id: 'search',
  title: 'Google search',
  defaultWide: true,
  async render(el) {
    const input = h('input', { type: 'search', name: 'q', class: 'grow search-input', placeholder: 'Search Google…', autocomplete: 'off', 'aria-label': 'Search Google' });
    const form = h('form', { class: 'row search-form', id: 'search-form', onsubmit: (e) => {
      e.preventDefault();
      const url = buildGoogleUrl(input.value);
      if (!url) return;
      window.open(url, '_blank', 'noopener');
      input.value = '';
    } }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Search'));
    el.append(form);
    setTimeout(() => input.focus(), 0);
  },
};
