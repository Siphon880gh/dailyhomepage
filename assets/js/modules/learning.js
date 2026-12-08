import { emptyState } from '../dom.js';

export default {
  id: 'learning',
  title: 'Learning',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
