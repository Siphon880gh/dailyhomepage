// Flashcards manager: global weighted review + deck overview + weight config.
import { h, emptyState, field, icon, panelToggle } from '../dom.js';
import { uid, timeUntil } from '../lib/util.js';
import { review, dueCards } from '../lib/sm2.js';
import { duration } from '../lib/visits.js';
import { initWeights, adjustWeights, toggleWeight, buildWeightedQueue } from '../lib/deckWeights.js';
import {
  normalizeReviewDisplay, displayModeLabel, removeCardFromQueue, tileBatchComplete, TILE_FACES, stepTileFace,
} from '../lib/flashcardReview.js';
import { flashActionButton, appendFlashKeyChrome, syncFlashcardCardChrome, wireFlashcardKeys } from '../lib/flashcardKeys.js';

const DISPLAY_OPTIONS = [
  { value: 'single', label: '1 by 1 in the card' },
  { value: 'tiles', label: '3 at a time — tiles' },
];

// Global review state; survives soft re-renders.
const view = {
  mode: 'home',
  revealed: false,
  focus: null,
  queue: null,
  sessionStartedAt: null,
  reviewedCount: 0,
  sessionDisplay: 'single',
  displayPref: 'single',
  displayMenuOpen: false,
  displaySaveError: null,
  activeTileId: null,
  tileFaceById: {},
  tileBatchCards: null,
  tileSaved: {},
  savingIds: {},
};

function focusLater(el, sel) {
  requestAnimationFrame(() => { const t = el.querySelector(sel); if (t && el.isConnected) t.focus({ preventScroll: true }); });
}

function sessionReset() {
  return {
    mode: 'home',
    revealed: false,
    focus: null,
    queue: null,
    sessionStartedAt: null,
    reviewedCount: 0,
    displayMenuOpen: false,
    activeTileId: null,
    tileFaceById: {},
    tileBatchCards: null,
    tileSaved: {},
    savingIds: {},
  };
}

function ensureTileBatch() {
  if (view.tileBatchCards?.length) return;
  if (!view.queue?.length) return;
  view.tileBatchCards = view.queue.slice(0, 3);
  view.tileSaved = {};
  view.tileFaceById = {};
  if (!view.activeTileId) view.activeTileId = view.tileBatchCards[0]?.id ?? null;
}

function nextUngradedTileId() {
  if (!view.tileBatchCards) return null;
  const pending = view.tileBatchCards.find((c) => !view.tileSaved[c.id]);
  return pending?.id ?? null;
}

function renderReviewDisplayCta(el, ctx, due, startReview, displayPref, go) {
  const menuId = 'flash-review-display-menu';
  const setPref = async (value) => {
    const norm = normalizeReviewDisplay(value);
    view.displayPref = norm;
    view.displayMenuOpen = false;
    view.displaySaveError = null;
    try {
      await ctx.db.setSetting('flashcards.reviewDisplay', norm);
    } catch (err) {
      view.displaySaveError = 'Could not save layout preference.';
    }
    ctx.refresh();
    focusLater(el, '.review-display-trigger');
  };

  const menu = h('div', {
    id: menuId,
    class: 'review-display-menu',
    role: 'menu',
    hidden: !view.displayMenuOpen,
  },
  ...DISPLAY_OPTIONS.map((opt) => {
    const selected = displayPref === opt.value;
    return h('button', {
      type: 'button',
      role: 'menuitemradio',
      'aria-checked': String(selected),
      class: 'review-display-option' + (selected ? ' is-selected' : ''),
      onclick: () => setPref(opt.value),
    }, ...(selected ? [icon('check')] : []), h('span', {}, opt.label));
  }));

  const trigger = h('button', {
    type: 'button',
    class: 'btn primary review-display-trigger',
    'aria-label': 'Choose global review layout',
    'aria-expanded': String(view.displayMenuOpen),
    'aria-controls': menuId,
    'aria-haspopup': 'menu',
    onclick: (e) => {
      e.stopPropagation();
      go({ displayMenuOpen: !view.displayMenuOpen });
    },
  }, icon('chevronDown'));

  const split = h('div', { class: 'review-display-split' },
    flashActionButton('Start global review', 'R', startReview, 'btn primary start-review', 'play'),
    trigger);

  const wrap = h('div', { class: 'review-cta' },
    split,
    h('p', { class: 'review-display-current meta' }, displayModeLabel(displayPref)),
    view.displaySaveError ? h('p', { class: 'form-error' }, view.displaySaveError) : null,
    menu);

  if (view.displayMenuOpen) {
    const ac = new AbortController();
    const close = () => { if (view.displayMenuOpen) go({ displayMenuOpen: false }); };
    requestAnimationFrame(() => {
      document.addEventListener('click', close, { once: true, signal: ac.signal });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          go({ displayMenuOpen: false });
          focusLater(el, '.review-display-trigger');
        }
      }, { signal: ac.signal });
    });
    el._displayMenuAc?.abort();
    el._displayMenuAc = ac;
  }

  return due.length ? wrap : null;
}

function renderTileReview(el, ctx, decks, go, gradeCard, endSession) {
  if (view.tileBatchCards && tileBatchComplete(view.tileBatchCards.map((c) => c.id), view.tileSaved)) {
    view.tileBatchCards = null;
    view.tileFaceById = {};
    view.activeTileId = null;
  }
  ensureTileBatch();
  if (!view.tileBatchCards?.length) return false;

  const elapsed = view.sessionStartedAt ? duration(Date.now() - view.sessionStartedAt) : null;
  const FACE_LABELS = { front: 'Front', back: 'Back', rate: 'Rate' };
  const tiles = h('div', { class: 'review-tiles' },
    ...view.tileBatchCards.map((card) => {
      const deck = decks.find((d) => d.id === card.deckId);
      const saved = !!view.tileSaved[card.id];
      const saving = !!view.savingIds[card.id];
      const active = view.activeTileId === card.id;
      const faceIdx = view.tileFaceById[card.id] ?? 0;
      const face = TILE_FACES[faceIdx];
      const sel = `[data-card-id="${card.id}"]`;
      const step = (dir) => {
        const next = stepTileFace(faceIdx, dir);
        go({
          tileFaceById: { ...view.tileFaceById, [card.id]: next },
          activeTileId: card.id,
          // Keep focus on the chevron that was used; at either end it disables, so hand focus to the other one.
          focus: `${sel} ${(dir > 0 ? next < TILE_FACES.length - 1 : next === 0) ? '.tile-next' : '.tile-prev'}`,
        });
      };
      const gradeBtn = (label, key, g, cls) => flashActionButton(label, key, () => gradeCard(card.id, g), cls, null);

      const body = saved
        ? h('p', { class: 'review-tile-done' }, icon('check'), 'Reviewed')
        : face === 'front'
          ? h('div', { class: 'tile-face tile-front' }, card.front)
          : face === 'back'
            ? h('div', { class: 'tile-face tile-back' }, card.back)
            : h('div', { class: 'grade-row tile-rate', role: 'group', 'aria-label': 'How well did you know it?' },
              gradeBtn('Again', '1', 'again', 'btn grade grade-again'),
              gradeBtn('Hard', '2', 'hard', 'btn grade grade-hard'),
              gradeBtn('Good', '3', 'good', 'btn primary grade grade-good'),
              gradeBtn('Easy', '4', 'easy', 'btn grade grade-easy'));

      const chevron = (dir) => h('button', {
        type: 'button',
        class: 'tile-chevron ' + (dir < 0 ? 'tile-prev' : 'tile-next'),
        'aria-label': dir < 0 ? 'Previous side' : 'Next side',
        disabled: saved || (dir < 0 ? faceIdx === 0 : faceIdx === TILE_FACES.length - 1),
        onclick: (e) => { e.stopPropagation(); step(dir); },
      }, icon(dir < 0 ? 'chevronLeft' : 'chevronRight'));

      return h('div', {
        class: 'review-tile is-face-' + face + (active ? ' is-active' : '') + (saved ? ' is-reviewed' : ''),
        tabindex: '0',
        'data-card-id': card.id,
        onfocusin: () => { view.activeTileId = card.id; },
        onclick: () => { view.activeTileId = card.id; },
      },
      chevron(-1),
      h('div', { class: 'tile-main' },
        h('div', { class: 'tile-head' },
          h('span', { class: 'tile-deck' }, deck ? deck.name : '–'),
          saved ? null : h('span', { class: 'tile-steps', 'aria-label': 'Side ' + (faceIdx + 1) + ' of 3: ' + FACE_LABELS[face] },
            ...TILE_FACES.map((f, i) => h('span', { class: 'tile-step' + (i === faceIdx ? ' is-current' : '') }, FACE_LABELS[f])))),
        body,
        saving ? h('p', { class: 'meta' }, 'Saving…') : null),
      chevron(1));
    }));

  el.append(
    h('details', { class: 'disclosure session-disclosure' },
      h('summary', {}, 'Global review' + (elapsed ? ' · ' + elapsed + ' in' : '') + ' · tiles'),
      h('div', { class: 'session-info-body' },
        h('div', { class: 'session-info-row' },
          h('span', {}, 'Reviewed this session'), h('span', { class: 'session-info-val' }, String(view.reviewedCount || 0))),
        h('div', { class: 'session-info-row' },
          h('span', {}, 'Cards remaining'), h('span', { class: 'session-info-val' }, String(view.queue.length))))),
    tiles,
    h('div', {}, flashActionButton('End session', 'Esc', endSession, 'btn link small end-session')));
  return true;
}

export default {
  id: 'flashcards',
  title: 'Flashcards',
  async render(el, ctx) {
    const [decks, cards] = await Promise.all([ctx.db.getAll('decks'), ctx.db.getAll('cards')]);
    const now = Date.now();
    const due = dueCards(cards, now);
    const go = patch => { Object.assign(view, patch); ctx.refresh(); };

    view.displayPref = normalizeReviewDisplay(await ctx.db.getSetting('flashcards.reviewDisplay', 'single'));

    let weights = await ctx.db.getSetting('flashcards.weights', null);
    const deckIds = decks.map(d => d.id);
    const savedIds = weights ? Object.keys(weights) : [];
    const needsInit = !weights
      || deckIds.some(id => !(id in weights))
      || savedIds.some(id => !deckIds.includes(id));
    if (needsInit) {
      weights = initWeights(deckIds);
      await ctx.db.setSetting('flashcards.weights', weights);
    }

    const saveWeights = async w => {
      weights = w;
      await ctx.db.setSetting('flashcards.weights', weights);
    };

    const badge = h('span', { class: 'pill due-badge' + (due.length ? ' has-due' : ''), id: 'due-count', dataset: { count: String(due.length) } },
      due.length ? due.length + ' due' : 'All done');

    const startReview = () => {
      const display = view.displayPref;
      go({
        mode: 'review',
        revealed: false,
        tileFaceById: {},
        activeTileId: null,
        tileBatchCards: null,
        tileSaved: {},
        savingIds: {},
        queue: null,
        sessionDisplay: display,
        focus: display === 'tiles' ? '.review-tile' : '.show-answer',
        sessionStartedAt: null,
        reviewedCount: 0,
        displayMenuOpen: false,
      });
    };

    if (view.mode === 'review') {
      if (!view.queue) {
        view.queue = buildWeightedQueue(due, decks, weights);
        view.sessionStartedAt = view.sessionStartedAt || Date.now();
        if (!view.sessionDisplay) view.sessionDisplay = view.displayPref;
      }

      if (!view.queue.length) {
        view.queue = null;
        const nextDueAt = cards.reduce((min, c) => (c.due ?? 0) > now ? Math.min(min, c.due) : min, Infinity);
        const nextLabel = Number.isFinite(nextDueAt) ? 'in ' + timeUntil(nextDueAt - now) : 'check individual decks';
        ctx.setTools(badge);
        syncFlashcardCardChrome(el, true);
        wireFlashcardKeys(el, {
          inReview: () => true,
          isRevealed: () => false,
          onReveal: () => {},
          onGrade: () => {},
          onEndSession: () => go(sessionReset()),
          shortcutsBlocked: () => view.displayMenuOpen,
        });
        el.append(
          emptyState('All caught up!', 'party'),
          h('details', { class: 'disclosure session-disclosure session-done' },
            h('summary', {}, 'Session complete'),
            h('div', { class: 'session-info-body' },
              h('div', { class: 'session-info-row' },
                h('span', {}, 'Reviewed this session'), h('span', { class: 'session-info-val' }, String(view.reviewedCount || 0))),
              h('div', { class: 'session-info-row' },
                h('span', {}, 'Next review'), h('span', { class: 'session-info-val' }, nextLabel)))),
          h('div', { class: 'review-cta' },
            h('button', { type: 'button', class: 'btn small primary try-again',
              onclick: () => go(sessionReset()) },
              'Try Again ', icon('chevronRight'))));
        appendFlashKeyChrome(el);
        return;
      }

      const endSession = () => { view.queue = null; go(sessionReset()); };

      const gradeCard = async (cardId, g) => {
        if (view.savingIds[cardId]) return;
        const card = view.tileBatchCards?.find((c) => c.id === cardId) || view.queue.find((c) => c.id === cardId);
        if (!card) return;
        view.savingIds = { ...view.savingIds, [cardId]: true };
        try {
          await ctx.db.put('cards', review(card, g, Date.now()));
          view.queue = removeCardFromQueue(view.queue, cardId);
          view.tileSaved = { ...view.tileSaved, [cardId]: true };
          view.reviewedCount = (view.reviewedCount || 0) + 1;
          const { [cardId]: _drop, ...restSaving } = view.savingIds;
          view.savingIds = restSaving;
          const nextId = nextUngradedTileId();
          go({
            activeTileId: nextId,
            focus: nextId ? `[data-card-id="${nextId}"]` : null,
          });
        } catch (err) {
          const { [cardId]: _drop, ...restSaving } = view.savingIds;
          view.savingIds = restSaving;
          ctx.refresh();
        }
      };

      const keyOpts = {
        inReview: () => true,
        shortcutsBlocked: () => view.displayMenuOpen,
        onEndSession: endSession,
        tileMode: () => view.sessionDisplay === 'tiles',
        activeCardId: () => view.activeTileId,
        isCardRevealed: (id) => (view.tileFaceById[id] ?? 0) > 0,
        onStepCard: (id, dir) => {
          const cur = view.tileFaceById[id] ?? 0;
          const next = stepTileFace(cur, dir);
          if (next === cur) return;
          go({ tileFaceById: { ...view.tileFaceById, [id]: next }, activeTileId: id, focus: `[data-card-id="${id}"]` });
        },
        onRevealCard: (id) => go({
          tileFaceById: { ...view.tileFaceById, [id]: stepTileFace(view.tileFaceById[id] ?? 0, 1) },
          activeTileId: id,
          focus: `[data-card-id="${id}"]`,
        }),
        onGradeCard: gradeCard,
      };

      syncFlashcardCardChrome(el, true);
      ctx.setTools(badge);

      if (view.sessionDisplay === 'tiles') {
        if (!view.activeTileId) view.activeTileId = view.queue[0]?.id ?? null;
        wireFlashcardKeys(el, {
          ...keyOpts,
          isRevealed: () => false,
          onReveal: () => {},
          onGrade: () => {},
        });
        renderTileReview(el, ctx, decks, go, gradeCard, endSession);
        appendFlashKeyChrome(el);
        if (view.focus) { focusLater(el, view.focus); view.focus = null; }
        return;
      }

      const card = view.queue[0] ?? null;
      const deck = decks.find(d => d.id === card.deckId);
      const elapsed = view.sessionStartedAt ? duration(Date.now() - view.sessionStartedAt) : null;
      const grade = async g => {
        await ctx.db.put('cards', review(card, g, Date.now()));
        view.queue = view.queue.slice(1);
        view.reviewedCount = (view.reviewedCount || 0) + 1;
        go({ revealed: false, focus: '.show-answer' });
      };

      wireFlashcardKeys(el, {
        ...keyOpts,
        isRevealed: () => view.revealed,
        onReveal: () => go({ revealed: true, focus: '.grade-good' }),
        onGrade: grade,
      });

      el.append(
        h('details', { class: 'disclosure session-disclosure' },
          h('summary', {}, 'Global review' + (elapsed ? ' · ' + elapsed + ' in' : '')),
          h('div', { class: 'session-info-body' },
            h('div', { class: 'session-info-row' },
              h('span', {}, 'Reviewed this session'), h('span', { class: 'session-info-val' }, String(view.reviewedCount || 0))),
            h('div', { class: 'session-info-row' },
              h('span', {}, 'Cards remaining'), h('span', { class: 'session-info-val' }, String(view.queue.length))))),
        h('div', { class: 'review' },
          h('div', { class: 'review-meta' },
            h('span', {}, deck ? deck.name : '–'),
            h('span', { class: 'pill' }, view.queue.length + ' left')),
          h('div', { class: 'flash' + (view.revealed ? ' is-revealed' : '') },
            h('div', { class: 'flash-front' }, card.front),
            view.revealed ? h('div', { class: 'flash-back' }, card.back) : null),
          view.revealed
            ? h('div', { class: 'grade-row', role: 'group', 'aria-label': 'How well did you know it?' },
              flashActionButton('Again', '1', () => grade('again'), 'btn grade grade-again'),
              flashActionButton('Hard', '2', () => grade('hard'), 'btn grade grade-hard'),
              flashActionButton('Good', '3', () => grade('good'), 'btn primary grade grade-good'),
              flashActionButton('Easy', '4', () => grade('easy'), 'btn grade grade-easy'))
            : flashActionButton('Show answer', 'Space', () => go({ revealed: true, focus: '.grade-good' }), 'btn primary show-answer', 'eye'),
          h('div', {}, flashActionButton('End session', 'Esc', endSession, 'btn link small end-session'))));
      appendFlashKeyChrome(el);
      if (view.focus) { focusLater(el, view.focus); view.focus = null; }
      return;
    }

    const nameInput = h('input', { type: 'text', name: 'deck-name', placeholder: 'Deck name', 'aria-label': 'New deck name' });
    const addDeckForm = h('form', { class: 'form settings-panel', hidden: true,
      onsubmit: async e => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return;
        const id = uid();
        await ctx.db.put('decks', { id, name, createdAt: Date.now() });
        location.reload();
      } },
      field('Deck name', nameInput),
      h('div', { class: 'form-actions' },
        h('button', { type: 'submit', class: 'btn small primary' }, 'Create deck')));

    const sliderEls = new Map();

    function buildSliderRows() {
      sliderEls.clear();
      return decks.map(d => {
        const w = weights[d.id] ?? 0;
        const disabled = w === 0;
        const pctEl = h('span', { class: 'weight-pct' + (disabled ? ' is-off' : '') }, w + '%');
        const slider = h('input', { type: 'range', class: 'weight-slider', min: '0', max: '100', value: String(w) });
        if (disabled) slider.setAttribute('disabled', '');
        slider.addEventListener('input', () => {
          const val = Number(slider.value);
          pctEl.textContent = val + '%';
          pctEl.classList.toggle('is-off', val === 0);
          const temp = adjustWeights(weights, d.id, val);
          for (const [id, { slider: s, pctEl: p }] of sliderEls) {
            if (id === d.id) continue;
            s.value = String(temp[id] ?? 0);
            p.textContent = (temp[id] ?? 0) + '%';
            p.classList.toggle('is-off', (temp[id] ?? 0) === 0);
          }
        });
        slider.addEventListener('change', async () => {
          await saveWeights(adjustWeights(weights, d.id, Number(slider.value)));
        });
        const toggleBtn = h('button', { type: 'button',
          class: 'btn icon-btn small' + (disabled ? '' : ' is-on'),
          title: disabled ? 'Enable for review' : 'Disable from review',
          'aria-pressed': String(!disabled),
          onclick: async () => {
            await saveWeights(toggleWeight(weights, d.id, deckIds));
            slidersBody.replaceChildren(...buildSliderRows());
          } }, icon(disabled ? 'eyeOff' : 'eye'));
        sliderEls.set(d.id, { slider, pctEl });
        return h('div', { class: 'weight-row' },
          h('div', { class: 'weight-row-top' },
            h('span', { class: 'weight-name' }, d.name), pctEl, toggleBtn),
          slider);
      });
    }

    const slidersBody = h('div', { class: 'weight-sliders' }, ...buildSliderRows());
    const weightsPanel = h('div', { class: 'settings-panel', hidden: true },
      h('p', { class: 'weight-hint' }, 'Drag to set how often each deck appears in global review:'),
      slidersBody);

    ctx.setTools(badge,
      panelToggle('sliders', 'Review weights', weightsPanel),
      panelToggle('plus', 'New deck', addDeckForm));

    syncFlashcardCardChrome(el, false);
    wireFlashcardKeys(el, {
      inReview: () => false,
      isRevealed: () => false,
      onReveal: () => {},
      onGrade: () => {},
      onEndSession: () => {},
      onStartReview: startReview,
      shortcutsBlocked: () => view.displayMenuOpen,
    });

    if (!decks.length) {
      el.append(addDeckForm, emptyState(
        'Create your first deck — each deck you add gets its own tile on the homepage.',
        'layers'));
      return;
    }

    el.append(
      addDeckForm,
      weightsPanel,
      renderReviewDisplayCta(el, ctx, due, startReview, view.displayPref, go)
        ?? (() => {
          const nextDueAt = cards.reduce((min, c) => (c.due ?? 0) > now ? Math.min(min, c.due) : min, Infinity);
          return h('p', { class: 'caught-up' }, icon('check'),
            Number.isFinite(nextDueAt) ? 'All caught up! Next review in ' + timeUntil(nextDueAt - now) + '.' : 'All caught up across all decks.');
        })(),
      h('ul', { class: 'list deck-list' }, ...decks.map(d => {
        const dc = cards.filter(c => c.deckId === d.id);
        const dd = due.filter(c => c.deckId === d.id).length;
        const w = weights[d.id] ?? 0;
        return h('li', {},
          h('span', { class: 'grow deck-link' }, icon('layers'), h('span', {}, d.name)),
          h('span', { class: 'meta deck-list-meta' },
            dc.length + (dc.length === 1 ? ' card' : ' cards'),
            dd ? h('span', { class: 'deck-due-pill' }, dd + ' due') : null),
          h('span', { class: 'deck-weight-badge' + (w === 0 ? ' is-off' : '') }, w === 0 ? 'off' : w + '%'));
      })));
    appendFlashKeyChrome(el);
  },
};