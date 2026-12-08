import { emptyState } from '../dom.js';

export default {
  id: 'news',
  title: 'News',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
