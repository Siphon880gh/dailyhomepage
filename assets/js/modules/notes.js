import { emptyState } from '../dom.js';

export default {
  id: 'notes',
  title: 'Notes',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
