import { emptyState } from '../dom.js';

export default {
  id: 'sites',
  title: 'Site reminders',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
