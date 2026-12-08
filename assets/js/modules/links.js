import { emptyState } from '../dom.js';

export default {
  id: 'links',
  title: 'Links',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
