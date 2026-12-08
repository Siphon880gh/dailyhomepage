// Per-deck tile module factory. Each deck created by the user becomes its own grid card.
import { h, emptyState, button, iconButton, field, icon, panelToggle } from '../dom.js';
import { uid, timeUntil } from '../lib/util.js';
import { newCard, review, dueCards } from '../lib/sm2.js';
import { timeSince, duration } from '../lib/visits.js';
import { flashActionButton, appendFlashKeyChrome, syncFlashcardCardChrome, wireFlashcardKeys } from '../lib/flashcardKeys.js';

const PAGE_SIZE = 3;
const SESSION_INTERVALS = [
  { ms: 6 * 3600000,  label: 'Every 6 hours' },
  { ms: 12 * 3600000, label: 'Every 12 hours' },
  { ms: 24 * 3600000, label: 'Daily (24h)' },
  { ms: 48 * 3600000, label: 'Every 2 days' },
];

const states = new Map();
function getState(id) {
  if (!states.has(id)) states.set(id, { mode: 'home', revealed: false, focus: null, cardPage: 0, sessionStartedAt: null, reviewedCount: 0 });
  return states.get(id);
}

function dueLabel(c, now) {
  if ((c.due ?? 0) <= now) return 'Due now';
  return 'In ' + Math.ceil((c.due - now) / 86400000) + 'd';
}
function focusLater(el, sel) {
  requestAnimationFrame(() => { const t = el.querySelector(sel); if (t && el.isConnected) t.focus({ preventScroll: true }); });
}

export function createDeckModule(deck) {
  let deckRef = { ...deck };
  return {
    id: 'deck-' + deck.id,
    title: deck.name,
    icon: 'layers',
    async render(el, ctx) {
      const allCards = await ctx.db.getAll('cards');
      const cards = allCards.filter(c => c.deckId === deckRef.id);
      const now = Date.now();
      const due = dueCards(cards, now);
      const state = getState(deckRef.id);
      const go = patch => { Object.assign(state, patch); ctx.refresh(); };

      const badge = h('span', { class: 'pill due-badge' + (due.length ? ' has-due' : '') },
        due.length ? due.length + ' due' : 'All done');

      const intervalMs = deckRef.sessionInterval || 24 * 3600000;
      const intervalLabel = SESSION_INTERVALS.find(o => o.ms === intervalMs)?.label || 'Daily (24h)';

      // --- Settings panel: rename + interval + delete ---
      const nameInput = h('input', { type: 'text', value: deckRef.name, 'aria-label': 'Deck name' });
      const intervalSelect = h('select', { 'aria-label': 'Review interval' },
        ...SESSION_INTERVALS.map(o => h('option', { value: String(o.ms), selected: o.ms === intervalMs }, o.label)));
      const settingsPanel = h('div', { class: 'settings-panel', hidden: true },
        h('form', { class: 'form', onsubmit: async e => {
          e.preventDefault();
          const newName = nameInput.value.trim();
          if (!newName) return;
          deckRef = { ...deckRef, name: newName, sessionInterval: Number(intervalSelect.value) };
          await ctx.db.put('decks', deckRef);
          el.closest('.card')?.querySelector('h2')?.replaceChildren(newName);
          settingsPanel.hidden = true;
        } },
          field('Deck name', nameInput),
          field('Review interval', intervalSelect),
          h('div', { class: 'row form-actions' },
            h('button', { type: 'submit', class: 'btn small primary' }, 'Save'),
            button('Delete deck', async () => {
              if (!confirm(`Delete "${deckRef.name}" and all ${cards.length} cards? This can't be undone.`)) return;
              for (const c of cards) await ctx.db.delete('cards', c.id);
              await ctx.db.delete('decks', deckRef.id);
              location.reload();
            }, 'btn small danger'))));

      // --- Add card form ---
      const front = h('input', { type: 'text', name: 'front', placeholder: 'Question' });
      const back = h('textarea', { name: 'back', rows: '2', placeholder: 'Answer' });
      const addForm = h('form', { class: 'form settings-panel deck-add-card', hidden: true,
        onsubmit: async e => {
          e.preventDefault();
          const f = front.value.trim(), b = back.value.trim();
          if (!f || !b) return;
          await ctx.db.put('cards', newCard({ id: uid(), deckId: deckRef.id, front: f, back: b, createdAt: Date.now() }));
          front.value = ''; back.value = '';
          ctx.refresh();
        } },
        field('Question', front),
        field('Answer', back),
        h('div', { class: 'form-actions' },
          h('button', { type: 'submit', class: 'btn small primary' }, icon('plus'), h('span', {}, 'Add card'))));

      // --- Review mode ---
      if (state.mode === 'review') {
        if (!state.sessionStartedAt) state.sessionStartedAt = Date.now();
        const card = due[0];

        // All done
        if (!card) {
          const diff = (state.sessionStartedAt + intervalMs) - Date.now();
          const nextLabel = diff <= 0 ? 'Ready now' : 'in ' + timeUntil(diff);
          syncFlashcardCardChrome(el, true);
          wireFlashcardKeys(el, {
            inReview: () => true,
            isRevealed: () => false,
            onReveal: () => {},
            onGrade: () => {},
            onEndSession: () => go({ mode: 'home', revealed: false, sessionStartedAt: null, reviewedCount: 0 }),
          });
          ctx.setTools(badge, panelToggle('sliders', 'Deck settings', settingsPanel));
          el.append(settingsPanel,
            emptyState('All caught up!', 'party'),
            h('details', { class: 'disclosure session-disclosure session-done' },
              h('summary', {}, 'Session complete'),
              h('div', { class: 'session-info-body' },
                h('div', { class: 'session-info-row' },
                  h('span', {}, 'Interval'), h('span', { class: 'session-info-val' }, intervalLabel)),
                h('div', { class: 'session-info-row' },
                  h('span', {}, 'Reviewed this session'), h('span', { class: 'session-info-val' }, String(state.reviewedCount || 0))),
                h('div', { class: 'session-info-row' },
                  h('span', {}, 'Next session'), h('span', { class: 'session-info-val' }, nextLabel)))),
            h('div', { class: 'review-cta' },
              h('button', { type: 'button', class: 'btn small primary try-again',
                onclick: () => go({ mode: 'home', revealed: false, sessionStartedAt: null, reviewedCount: 0 }) },
                'Try Again ', icon('chevronRight'))));
          appendFlashKeyChrome(el);
          return;
        }

        const elapsed = duration(Date.now() - state.sessionStartedAt);
        const grade = async g => {
          await ctx.db.put('cards', review(card, g, Date.now()));
          state.reviewedCount = (state.reviewedCount || 0) + 1;
          go({ revealed: false, focus: '.show-answer' });
        };
        const endSession = () => go({ mode: 'home', revealed: false, sessionStartedAt: null, reviewedCount: 0 });
        syncFlashcardCardChrome(el, true);
        wireFlashcardKeys(el, {
          inReview: () => true,
          isRevealed: () => state.revealed,
          onReveal: () => go({ revealed: true, focus: '.grade-good' }),
          onGrade: grade,
          onEndSession: endSession,
        });
        ctx.setTools(badge, panelToggle('sliders', 'Deck settings', settingsPanel));
        el.append(settingsPanel,
          h('details', { class: 'disclosure session-disclosure' },
            h('summary', {}, intervalLabel + ' · ' + elapsed + ' in'),
            h('div', { class: 'session-info-body' },
              h('div', { class: 'session-info-row' },
                h('span', {}, 'Reviewed this session'), h('span', { class: 'session-info-val' }, String(state.reviewedCount || 0))),
              h('div', { class: 'session-info-row' },
                h('span', {}, 'Cards remaining'), h('span', { class: 'session-info-val' }, String(due.length))))),
          h('div', { class: 'review' },
            h('div', { class: 'review-meta' },
              h('span', {}, deckRef.name),
              h('span', { class: 'pill' }, due.length + ' left')),
            h('div', { class: 'flash' + (state.revealed ? ' is-revealed' : '') },
              h('div', { class: 'flash-front' }, card.front),
              state.revealed ? h('div', { class: 'flash-back' }, card.back) : null),
            state.revealed
              ? h('div', { class: 'grade-row', role: 'group', 'aria-label': 'How well did you know it?' },
                  flashActionButton('Again', '1', () => grade('again'), 'btn grade grade-again'),
                  flashActionButton('Hard', '2', () => grade('hard'), 'btn grade grade-hard'),
                  flashActionButton('Good', '3', () => grade('good'), 'btn primary grade grade-good'),
                  flashActionButton('Easy', '4', () => grade('easy'), 'btn grade grade-easy'))
              : flashActionButton('Show answer', 'Space', () => go({ revealed: true, focus: '.grade-good' }), 'btn primary show-answer', 'eye'),
            h('div', {}, flashActionButton('End session', 'Esc', endSession, 'btn link small end-session'))));
        appendFlashKeyChrome(el);
        if (state.focus) { focusLater(el, state.focus); state.focus = null; }
        return;
      }

      // --- Home mode ---
      ctx.setTools(badge,
        panelToggle('plus', 'Add card', addForm),
        panelToggle('sliders', 'Deck settings', settingsPanel));

      // 3-card pagination
      const totalPages = Math.ceil(cards.length / PAGE_SIZE);
      if (state.cardPage >= totalPages && totalPages > 0) state.cardPage = totalPages - 1;
      const page = state.cardPage;
      const pageCards = cards.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

      syncFlashcardCardChrome(el, false);
      wireFlashcardKeys(el, {
        inReview: () => false,
        isRevealed: () => false,
        onReveal: () => {},
        onGrade: () => {},
        onEndSession: () => {},
        onStartReview: () => go({ mode: 'review', revealed: false, focus: '.show-answer', sessionStartedAt: null, reviewedCount: 0 }),
      });

      el.append(
        settingsPanel,
        addForm,
        due.length
          ? h('div', { class: 'review-cta' }, flashActionButton('Start review', 'R', () => go({ mode: 'review', revealed: false, focus: '.show-answer', sessionStartedAt: null, reviewedCount: 0 }), 'btn primary start-review', 'play'))
          : h('p', { class: 'caught-up' }, icon('check'), 'All caught up for today.'),
        cards.length
          ? h('div', {},
              h('ul', { class: 'list cards-list' }, ...pageCards.map(c =>
                h('li', {},
                  h('div', { class: 'grow' },
                    h('div', { class: 'card-q' }, c.front),
                    h('div', { class: 'meta' }, c.back)),
                  h('span', { class: 'meta card-due' + ((c.due ?? 0) <= now ? ' is-due' : '') },
                    dueLabel(c, now),
                    c.lastReviewedAt ? ', reviewed ' + timeSince(c.lastReviewedAt, now) : ''),
                  h('div', { class: 'row-actions' },
                    iconButton('trash', 'Delete card', async () => {
                      await ctx.db.delete('cards', c.id); ctx.refresh();
                    }, 'small danger'))))),
              totalPages > 1
                ? h('div', { class: 'cards-pagination' },
                    iconButton('chevronLeft', 'Previous page', () => go({ cardPage: page - 1 }), 'small', page === 0 ? { disabled: true } : {}),
                    h('span', { class: 'page-info' }, (page + 1) + ' / ' + totalPages),
                    iconButton('chevronRight', 'Next page', () => go({ cardPage: page + 1 }), 'small', page >= totalPages - 1 ? { disabled: true } : {}))
                : null)
          : emptyState('No cards yet. Click + to add your first card.'));
      appendFlashKeyChrome(el);
    },
  };
}
