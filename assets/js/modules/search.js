import { emptyState } from '../dom.js';

export default {
  id: 'search',
  title: 'Search',
  defaultWide: true,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
