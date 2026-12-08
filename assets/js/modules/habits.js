import { emptyState } from '../dom.js';

export default {
  id: 'habits',
  title: 'Habits',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
