import { emptyState } from '../dom.js';

export default {
  id: 'weather',
  title: 'Weather',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
