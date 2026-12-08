import { emptyState } from '../dom.js';

export default {
  id: 'flashcards',
  title: 'Flashcards',
  defaultWide: false,
  async render(el) {
    el.append(emptyState('Nothing here yet.'));
  },
};
