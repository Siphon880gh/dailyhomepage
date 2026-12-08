import { emptyState } from '../dom.js';

export default {
  id: 'stocks',
  title: 'Stocks',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
