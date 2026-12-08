import { h, emptyState, button } from '../dom.js';
import { uid } from '../lib/util.js';
import { newCard, review, dueCards } from '../lib/sm2.js';
import { timeSince } from '../lib/visits.js';

// Module view state survives re-renders: { mode: 'home' | 'review' | 'deck', deckId, revealed }
const view = { mode: 'home', deckId: null, revealed: false };

function dueLabel(c, now) {
  if ((c.due ?? 0) <= now) return 'due now';
  const days = Math.ceil((c.due - now) / 86400000);
  return 'in ' + days + 'd';
}

export default {
  id: 'flashcards',
  title: 'Flashcards',
  async render(el, ctx) {
    const [decks, cards] = await Promise.all([ctx.db.getAll('decks'), ctx.db.getAll('cards')]);
    const now = Date.now();
    const due = dueCards(cards, now);
    const go = (patch) => { Object.assign(view, patch); ctx.refresh(); };
    ctx.setTools(h('span', { class: 'due-badge' + (due.length ? ' has-due' : ''), id: 'due-count', dataset: { count: String(due.length) } }, due.length + ' due'));

    if (view.mode === 'review') {
      const card = due[0];
      if (!card) {
        el.append(emptyState('Nothing due. Nice work! 🎉', button('Back to decks', () => go({ mode: 'home' }))));
        return;
      }
      const deck = decks.find((d) => d.id === card.deckId);
      const grade = async (g) => { await ctx.db.put('cards', review(card, g, Date.now())); go({ revealed: false }); };
      el.append(h('div', { class: 'review' },
        h('div', { class: 'small muted' }, (deck ? deck.name : 'Deck') + ' · ' + due.length + ' left'),
        h('div', { class: 'flash-front' }, card.front),
        view.revealed
          ? h('div', {}, h('div', { class: 'flash-back' }, card.back),
            h('div', { class: 'row grade-row' },
              button('Again', () => grade('again'), 'btn grade-again'),
              button('Hard', () => grade('hard'), 'btn grade-hard'),
              button('Good', () => grade('good'), 'btn primary grade-good'),
              button('Easy', () => grade('easy'), 'btn grade-easy')))
          : button('Show answer', () => go({ revealed: true }), 'btn primary show-answer'),
        h('div', {}, button('End session', () => go({ mode: 'home', revealed: false }), 'btn link small'))));
      return;
    }

    if (view.mode === 'deck') {
      const deck = decks.find((d) => d.id === view.deckId);
      if (!deck) { view.mode = 'home'; return this.render(el, ctx); }
      const deckCards = cards.filter((c) => c.deckId === deck.id);
      const front = h('input', { type: 'text', name: 'front', placeholder: 'Front (question)' });
      const back = h('textarea', { name: 'back', rows: '2', placeholder: 'Back (answer)' });
      el.append(
        h('div', { class: 'row' }, button('← Decks', () => go({ mode: 'home' }), 'btn link small'), h('strong', { class: 'grow' }, deck.name),
          button('Delete deck', async () => {
            if (!confirm(`Delete deck "${deck.name}" and its ${deckCards.length} cards?`)) return;
            for (const c of deckCards) await ctx.db.delete('cards', c.id);
            await ctx.db.delete('decks', deck.id);
            go({ mode: 'home' });
          }, 'btn small danger')),
        h('form', { class: 'form', onsubmit: async (e) => {
          e.preventDefault();
          if (!front.value.trim() || !back.value.trim()) return;
          await ctx.db.put('cards', newCard({ id: uid(), deckId: deck.id, front: front.value.trim(), back: back.value.trim(), createdAt: Date.now() }));
          ctx.refresh();
        } }, front, back, h('div', {}, h('button', { type: 'submit', class: 'btn primary small' }, 'Add card'))),
        deckCards.length ? h('ul', { class: 'list cards-list' }, deckCards.map((c) => h('li', {},
          h('div', { class: 'grow' }, h('div', {}, c.front), h('div', { class: 'small muted' }, c.back)),
          h('span', { class: 'small muted' }, dueLabel(c, now), c.lastReviewedAt ? ' · reviewed ' + timeSince(c.lastReviewedAt, now) : ''),
          button('✕', async () => { await ctx.db.delete('cards', c.id); ctx.refresh(); }, 'btn link small danger'))))
          : emptyState('No cards in this deck yet.'));
      return;
    }

    // Home: decks overview.
    const name = h('input', { type: 'text', name: 'deck-name', class: 'grow', placeholder: 'New deck name' });
    const deckForm = h('form', { class: 'row', onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return;
      const id = uid();
      await ctx.db.put('decks', { id, name: name.value.trim(), createdAt: Date.now() });
      go({ mode: 'deck', deckId: id });
    } }, name, h('button', { type: 'submit', class: 'btn small' }, '+ Deck'));

    if (!decks.length) {
      el.append(emptyState('No decks yet. Create one for your must-know facts.'), deckForm);
      return;
    }
    el.append(
      due.length
        ? h('div', { class: 'row review-cta' }, button(`Review ${due.length} due`, () => go({ mode: 'review', revealed: false }), 'btn primary start-review'))
        : h('div', { class: 'state-empty' }, 'Nothing due. Nice work! 🎉'),
      h('ul', { class: 'list' }, decks.map((d) => {
        const dc = cards.filter((c) => c.deckId === d.id);
        const dd = due.filter((c) => c.deckId === d.id).length;
        return h('li', { dataset: { deck: d.id } },
          h('a', { href: '#', class: 'grow', onclick: (e) => { e.preventDefault(); go({ mode: 'deck', deckId: d.id }); } }, d.name),
          h('span', { class: 'small muted' }, `${dd} due · ${dc.length} cards`));
      })),
      deckForm);
  },
};
