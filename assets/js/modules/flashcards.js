// Flashcards: global weighted review, card search, plus per-deck Review / Quiz me / Manage / Delete from the deck list.
import { h, emptyState, field, icon, panelToggle, iconButton, button, openPopoverMenu } from '../dom.js';
import { uid, timeUntil } from '../lib/util.js';
import { review, dueCards, newCard } from '../lib/sm2.js';
import { duration } from '../lib/visits.js';
import { initWeights, adjustWeights, toggleWeight, buildWeightedQueue } from '../lib/deckWeights.js';
import {
  normalizeReviewDisplay, displayModeLabel, removeCardFromQueue, tileBatchComplete, TILE_FACES, stepTileFace,
  deckDueQueue, quizQueue, scoreQuiz, allSessionTiles, dueNudge,
  isQuizKind, searchCards, quizCards, searchReviewQueue,
} from '../lib/flashcardReview.js';
import { flashActionButton, appendFlashKeyChrome, syncFlashcardCardChrome, wireFlashcardKeys } from '../lib/flashcardKeys.js';
import { ensureArchivedDeck, isArchivedDeck, visibleDecks } from '../lib/flashcardDecks.js';
import { moveForm } from '../lib/moveForm.js';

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
  // Undo for reviewed tiles: cardId -> { card (pre-review copy), laterIds, quizStats } (in memory only).
  tileUndo: {},
  // Tiles graded from the "Open all" modal that aren't in the current batch of 3; kept visible so they can be undone.
  heldGraded: [],
  // 'global' | 'deck' (one deck's due cards) | 'quiz' (whole deck, no scheduling changes)
  // | 'search-quiz' | 'search-review' (cards that matched a front-or-back search)
  sessionKind: 'global',
  sessionDeckId: null,
  sessionCardIds: null,
  sessionQuery: '',
  quizStats: null,
  quizTotal: 0,
  searchOpen: false,
  searchQuery: '',
  // mode 'manage': edit one deck's cards
  manageDeckId: null,
  managePage: 0,
  editingCardId: null,
  movingCardId: null,
  // "Open all (N)" modal listing every tile of the tile-mode session.
  allOpen: false,
};

const FACE_LABELS = { front: 'Front', back: 'Back', rate: 'Rate' };

// One review tile (front → back → rate, stepped with the side chevrons or the Front / Back / Rate labels).
// Shared by the 3-tile review view and the "Open all" modal.
function reviewTile(card, decks, go, gradeCard, undoCard) {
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
  const showFace = (i) => {
    go({
      tileFaceById: { ...view.tileFaceById, [card.id]: i },
      activeTileId: card.id,
      focus: `${sel} .tile-step[data-face="${TILE_FACES[i]}"]`,
    });
  };
  const doneLabel = isQuizKind(view.sessionKind) ? 'Answered' : 'Reviewed';
  const body = saved
    ? h('div', { class: 'review-tile-done' }, icon('check'), h('span', {}, doneLabel),
      view.tileUndo?.[card.id] ? h('button', {
        type: 'button', class: 'btn small tile-undo',
        'aria-label': 'Undo: mark this card as not ' + doneLabel.toLowerCase() + ' and choose a rating again',
        title: 'Undo and choose a rating again',
        disabled: saving,
        onclick: (e) => { e.stopPropagation(); undoCard(card.id); },
      }, icon('refresh'), h('span', {}, 'Undo')) : null)
    : face === 'front'
      ? h('div', { class: 'tile-face tile-front' }, card.front)
      : face === 'back'
        ? h('div', { class: 'tile-face tile-back' }, card.back)
        : Object.assign(gradeButtons((g) => gradeCard(card.id, g)), { className: 'grade-row tile-rate' + (isQuizKind(view.sessionKind) ? ' grade-row-quiz' : '') });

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
      saved ? null : h('span', { class: 'tile-steps', role: 'group', 'aria-label': 'Side ' + (faceIdx + 1) + ' of 3: ' + FACE_LABELS[face] },
        ...TILE_FACES.map((f, i) => h('button', {
          type: 'button',
          class: 'tile-step' + (i === faceIdx ? ' is-current' : ''),
          dataset: { face: f },
          'aria-current': i === faceIdx ? 'true' : null,
          'aria-label': 'Show ' + FACE_LABELS[f].toLowerCase(),
          onclick: (e) => {
            e.stopPropagation();
            if (i === faceIdx) { view.activeTileId = card.id; return; }
            showFace(i);
          },
        }, FACE_LABELS[f])))),
    body,
    saving ? h('p', { class: 'meta' }, 'Saving…') : null),
  chevron(1));
}

// Modal with every tile of the session, scrollable. Lives on <body> so it survives module re-renders.
let allModal = null; // { dialog, scrollEl, opener }
let modalFocus = null; // selector inside the modal to focus after the next render
function closeAllTiles(go) {
  if (!allModal) { view.allOpen = false; return; }
  const { dialog } = allModal;
  allModal = null;
  view.allOpen = false;
  dialog.close();
  dialog.remove();
  document.body.classList.remove('has-modal');
  // Back to the "Open all" button; if it's gone (3 or fewer tiles left), to the active tile.
  const back = document.querySelector('[data-module="flashcards"] .open-all-tiles') ? '.open-all-tiles' : '.review-tile';
  if (go) go({ focus: back });
  else focusLater(document.querySelector('[data-module="flashcards"]') || document.body, back);
}

function syncAllTilesModal(decks, go, gradeCard, undoCard) {
  const tiles = sessionTilesForModal();
  if (!view.allOpen || view.sessionDisplay !== 'tiles' || view.mode !== 'review' || !tiles.length) {
    if (allModal) closeAllTiles();
    return;
  }
  if (!allModal) {
    const scrollEl = h('div', { class: 'tiles-modal-body' });
    const dialog = h('dialog', {
      class: 'tiles-modal', 'aria-labelledby': 'tiles-modal-title',
      // A click on the backdrop lands on the <dialog> itself; clicks inside land on its children.
      onclick: (e) => { if (e.target === dialog) closeAllTiles(go); },
      oncancel: (e) => { e.preventDefault(); closeAllTiles(go); },
    },
    h('div', { class: 'tiles-modal-panel' },
      h('div', { class: 'tiles-modal-head' },
        h('h2', { class: 'tiles-modal-title', id: 'tiles-modal-title' }),
        iconButton('x', 'Close all tiles', () => closeAllTiles(go), 'tiles-modal-close')),
      scrollEl));
    document.body.append(dialog);
    dialog.showModal();
    document.body.classList.add('has-modal');
    allModal = { dialog, scrollEl, opener: document.querySelector('[data-module="flashcards"] .open-all-tiles') };
  }
  const { dialog, scrollEl } = allModal;
  dialog.querySelector('.tiles-modal-title').textContent = 'All tiles (' + tiles.length + ')';
  const top = scrollEl.scrollTop;
  scrollEl.replaceChildren(h('div', { class: 'review-tiles tiles-modal-grid' }, ...tiles.map((c) => reviewTile(c, decks, go, gradeCard, undoCard))));
  scrollEl.scrollTop = top;
  // Keep keyboard focus inside the modal: after stepping or grading a tile, follow it there.
  if (modalFocus) {
    const t = scrollEl.querySelector(modalFocus);
    if (t) t.focus({ preventScroll: true });
    modalFocus = null;
  }
  if (!dialog.contains(document.activeElement)) dialog.querySelector('.tiles-modal-close').focus({ preventScroll: true });
}

const MANAGE_PAGE_SIZE = 6;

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
    tileUndo: {},
    heldGraded: [],
    sessionKind: 'global',
    sessionDeckId: null,
    sessionCardIds: null,
    sessionQuery: '',
    quizStats: null,
    quizTotal: 0,
    manageDeckId: null,
    managePage: 0,
    editingCardId: null,
    movingCardId: null,
    allOpen: false,
  };
}

function sessionDeckName(decks) {
  return decks.find((d) => d.id === view.sessionDeckId)?.name || 'Deck';
}

function sessionTitle(decks) {
  if (view.sessionKind === 'search-quiz') return view.sessionQuery ? 'Quiz · “' + view.sessionQuery + '”' : 'Search quiz';
  if (view.sessionKind === 'search-review') return view.sessionQuery ? 'Review · “' + view.sessionQuery + '”' : 'Search review';
  if (view.sessionKind === 'quiz') return sessionDeckName(decks) + ' quiz';
  if (view.sessionKind === 'deck') return sessionDeckName(decks) + ' review';
  return 'Global review';
}

// Session summary disclosure, shared by the 1-by-1 and tile layouts.
function sessionDisclosure(decks, suffix = '') {
  const elapsed = view.sessionStartedAt ? duration(Date.now() - view.sessionStartedAt) : null;
  const row = (label, val) => h('div', { class: 'session-info-row' }, h('span', {}, label), h('span', { class: 'session-info-val' }, String(val)));
  const rows = isQuizKind(view.sessionKind)
    ? [row('Got it', view.quizStats?.got || 0), row('Missed', view.quizStats?.missed || 0), row('Cards remaining', view.queue.length)]
    : [row('Reviewed this session', view.reviewedCount || 0), row('Cards remaining', view.queue.length)];
  return h('details', { class: 'disclosure session-disclosure' },
    h('summary', {}, sessionTitle(decks) + (elapsed ? ' · ' + elapsed + ' in' : '') + suffix),
    h('div', { class: 'session-info-body' }, ...rows));
}

// Rating buttons. A quiz only asks "did you know it?" and never changes scheduling.
function gradeButtons(onGrade) {
  const b = (label, key, g, cls) => flashActionButton(label, key, () => onGrade(g), cls, null);
  if (isQuizKind(view.sessionKind)) {
    return h('div', { class: 'grade-row grade-row-quiz', role: 'group', 'aria-label': 'Did you know it?' },
      b('Missed', '1', 'again', 'btn grade grade-again'),
      b('Got it', '2', 'good', 'btn primary grade grade-good'));
  }
  return h('div', { class: 'grade-row', role: 'group', 'aria-label': 'How well did you know it?' },
    b('Again', '1', 'again', 'btn grade grade-again'),
    b('Hard', '2', 'hard', 'btn grade grade-hard'),
    b('Good', '3', 'good', 'btn primary grade grade-good'),
    b('Easy', '4', 'easy', 'btn grade grade-easy'));
}

function ensureTileBatch() {
  if (view.tileBatchCards?.length) return;
  if (!view.queue?.length) return;
  view.tileBatchCards = view.queue.slice(0, 3);
  view.tileSaved = {};
  view.tileFaceById = {};
  if (!view.activeTileId) view.activeTileId = view.tileBatchCards[0]?.id ?? null;
}

// Tiles for the "Open all" modal: the session's tiles plus any graded outside the current batch.
function sessionTilesForModal() {
  const tiles = allSessionTiles(view.queue, view.tileBatchCards);
  const have = new Set(tiles.map((c) => c.id));
  return [...tiles, ...(view.heldGraded || []).filter((c) => !have.has(c.id))];
}

// Put an undone card back into the queue before the first card that followed it when it was graded.
function insertRestoredCard(queue, card, laterIds) {
  const q = Array.isArray(queue) ? queue : [];
  if (q.some((c) => c.id === card.id)) return q;
  const later = new Set(laterIds || []);
  const i = q.findIndex((c) => later.has(c.id));
  const next = q.slice();
  next.splice(i === -1 ? next.length : i, 0, card);
  return next;
}

// A finished batch of 3 stays on screen (faded, with Undo) until the user moves on with "Next tiles".
function tileBatchDone() {
  return !!view.tileBatchCards?.length && tileBatchComplete(view.tileBatchCards.map((c) => c.id), view.tileSaved);
}

function nextUngradedTileId() {
  if (!view.tileBatchCards) return null;
  const pending = view.tileBatchCards.find((c) => !view.tileSaved[c.id]);
  return pending?.id ?? null;
}

// Nudge under "Start global review" while cards are due: days since cards started waiting, and the last review.
function dueNudgeLine(due, cards, now) {
  const n = dueNudge(due, cards, now);
  if (!n) return null;
  return h('p', { class: 'due-nudge', role: 'status' }, icon('clock'),
    h('span', { class: 'due-nudge-text' }, h('span', {}, n.dayText + ' since none were due'), h('span', {}, 'Last done: ' + n.lastText)));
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

function renderTileReview(el, ctx, decks, go, gradeCard, endSession, undoCard) {
  ensureTileBatch();
  if (!view.tileBatchCards?.length) return false;

  const tiles = h('div', { class: 'review-tiles' },
    ...view.tileBatchCards.map((card) => reviewTile(card, decks, go, gradeCard, undoCard)));

  // "Open all (N)" only when the session has more tiles than the 3 shown here.
  const allCount = sessionTilesForModal().length;
  const openAll = allCount > 3
    ? button('Open all (' + allCount + ')', (e) => {
      view.allOpen = true;
      syncAllTilesModal(decks, go, gradeCard, undoCard);
    }, 'btn small open-all-tiles', 'expand')
    : null;

  const nextTiles = tileBatchDone() && view.queue.length
    ? button('Next tiles', () => {
      view.tileBatchCards = null;
      view.tileSaved = {};
      view.tileUndo = {};
      view.heldGraded = [];
      view.tileFaceById = {};
      view.activeTileId = null;
      go({ focus: '.review-tile' });
    }, 'btn small primary next-tiles', 'chevronRight')
    : null;

  el.append(
    h('div', { class: 'tiles-toolbar' }, sessionDisclosure(decks, ' · tiles'), openAll),
    tiles,
    h('div', { class: 'tiles-footer' },
      flashActionButton('End session', 'Esc', endSession, 'btn link small end-session'),
      nextTiles));
  return true;
}

// Manage one deck: rename, add cards, edit or delete existing ones.
function renderManage(el, ctx, deck, deckCards, decks, now, go, deleteDeck) {
  const back = () => go({ mode: 'home', manageDeckId: null, managePage: 0, editingCardId: null });

  const nameInput = h('input', { type: 'text', value: deck.name, 'aria-label': 'Deck name' });
  const renameForm = h('form', { class: 'manage-rename', onsubmit: async (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name || name === deck.name || decks.some((d) => d.id !== deck.id && d.name.toLowerCase() === name.toLowerCase())) return;
    await ctx.db.put('decks', { ...deck, name });
    ctx.refresh();
  } }, nameInput, h('button', { type: 'submit', class: 'btn small' }, 'Rename'));

  const front = h('input', { type: 'text', name: 'front', placeholder: 'Question', 'aria-label': 'Question' });
  const backIn = h('textarea', { name: 'back', rows: '2', placeholder: 'Answer', 'aria-label': 'Answer' });
  const addForm = h('form', { class: 'form manage-add', onsubmit: async (e) => {
    e.preventDefault();
    const f = front.value.trim(), b = backIn.value.trim();
    if (!f || !b) { (f ? backIn : front).focus(); return; }
    await ctx.db.put('cards', newCard({ id: uid(), deckId: deck.id, front: f, back: b, createdAt: Date.now() }));
    view.focus = '.manage-add input[name="front"]';
    ctx.refresh();
  } },
  h('p', { class: 'manage-label' }, 'Add a card'),
  front, backIn,
  h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn small primary' }, icon('plus'), h('span', {}, 'Add card'))));

  const pages = Math.max(1, Math.ceil(deckCards.length / MANAGE_PAGE_SIZE));
  const page = Math.min(view.managePage || 0, pages - 1);
  const shown = [...deckCards].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(page * MANAGE_PAGE_SIZE, (page + 1) * MANAGE_PAGE_SIZE);

  const cardRow = (c) => {
    if (view.movingCardId === c.id) {
      return h('li', { class: 'manage-card is-moving' },
        h('div', { class: 'grow' }, h('div', { class: 'card-q' }, c.front),
          moveForm([...decks].sort((a, b) => Number(isArchivedDeck(b)) - Number(isArchivedDeck(a))), c.deckId, 'Move to deck', async (deckId) => {
            await ctx.db.put('cards', { ...c, deckId });
            go({ movingCardId: null });
          }, () => go({ movingCardId: null }))));
    }
    if (view.editingCardId === c.id) {
      const f = h('input', { type: 'text', value: c.front, 'aria-label': 'Question' });
      const b = h('textarea', { rows: '2', 'aria-label': 'Answer' }, c.back);
      return h('li', { class: 'manage-card is-editing' }, h('form', { class: 'form', onsubmit: async (e) => {
        e.preventDefault();
        if (!f.value.trim() || !b.value.trim()) return;
        await ctx.db.put('cards', { ...c, front: f.value.trim(), back: b.value.trim() });
        go({ editingCardId: null });
      } }, f, b, h('div', { class: 'row form-actions' },
        h('button', { type: 'submit', class: 'btn small primary' }, 'Save'),
        button('Cancel', () => go({ editingCardId: null }), 'btn small link'))));
    }
    const isDue = (c.due ?? 0) <= now;
    return h('li', { class: 'manage-card' },
      h('div', { class: 'grow' },
        h('div', { class: 'card-q' }, c.front),
        h('div', { class: 'meta card-a' }, c.back)),
      h('span', { class: 'meta card-due' + (isDue ? ' is-due' : '') }, isDue ? 'Due' : 'In ' + timeUntil(c.due - now)),
      h('div', { class: 'row-actions' },
        iconButton('folder', 'Move card to deck', () => go({ movingCardId: c.id, editingCardId: null }), 'small move-card'),
        iconButton('pencil', 'Edit card', () => go({ editingCardId: c.id, focus: '.manage-card.is-editing input' }), 'small'),
        iconButton('trash', 'Delete card', async () => { await ctx.db.delete('cards', c.id); ctx.refresh(); }, 'small danger')));
  };

  el.append(
    h('div', { class: 'manage-head' },
      button('Decks', back, 'btn small link manage-back', 'chevronLeft'),
      h('span', { class: 'manage-count meta' }, deckCards.length + (deckCards.length === 1 ? ' card' : ' cards'))),
    isArchivedDeck(deck) ? h('h3', { class: 'deck-title meta' }, 'Archived') : renameForm,
    addForm,
    deckCards.length
      ? h('ul', { class: 'list cards-list manage-list' }, ...shown.map(cardRow))
      : h('p', { class: 'meta manage-empty' }, 'No cards yet. Add the first one above.'),
    pages > 1
      ? h('div', { class: 'cards-pagination' },
        iconButton('chevronLeft', 'Previous page', () => go({ managePage: page - 1 }), 'small', page === 0 ? { disabled: true } : {}),
        h('span', { class: 'page-info' }, (page + 1) + ' / ' + pages),
        iconButton('chevronRight', 'Next page', () => go({ managePage: page + 1 }), 'small', page >= pages - 1 ? { disabled: true } : {}))
      : '',
    isArchivedDeck(deck) ? null : h('div', { class: 'manage-foot' },
      button('Delete deck…', () => deleteDeck(deck, deckCards), 'btn small link danger')));
  if (view.focus) { focusLater(el, view.focus); view.focus = null; }
}

function searchStatusText(query, count) {
  const q = String(query ?? '').trim();
  if (!q) return 'Type a word from the front or back of a card.';
  if (!count) return 'No cards match “' + q + '”.';
  return count + (count === 1 ? ' card matches' : ' cards match');
}

// Search panel: live matches on front or back, then Quiz or Review those cards.
function buildSearchPanel(cards, decks, startReview) {
  const panel = h('div', { class: 'settings-panel flash-search', hidden: !view.searchOpen });
  const input = h('input', {
    type: 'search', name: 'flash-search',
    placeholder: 'Search front or back', value: view.searchQuery,
    'aria-label': 'Search cards by front or back',
  });
  const status = h('p', { class: 'meta flash-search-status', role: 'status' });
  const results = h('ul', { class: 'list flash-search-results' });
  const startMatches = (kind) => {
    const ids = searchCards(cards, view.searchQuery).map((c) => c.id);
    if (!ids.length) return;
    startReview(kind, null, ids, view.searchQuery.trim());
  };
  const quizBtn = button('Quiz', () => startMatches('search-quiz'), 'btn small primary flash-search-quiz', 'book');
  const reviewBtn = button('Review', () => startMatches('search-review'), 'btn small flash-search-review', 'play');
  const actions = h('div', { class: 'flash-search-actions' }, quizBtn, reviewBtn);

  const draw = (toggle) => {
    const matches = searchCards(cards, view.searchQuery);
    status.textContent = searchStatusText(view.searchQuery, matches.length);
    results.replaceChildren(...matches.map((c) => {
      const deck = decks.find((d) => d.id === c.deckId);
      return h('li', { class: 'flash-search-hit' },
        h('div', { class: 'grow' },
          h('div', { class: 'card-q' }, c.front),
          h('div', { class: 'meta card-a' }, c.back)),
        h('span', { class: 'meta flash-search-deck' }, deck ? deck.name : '–'));
    }));
    results.hidden = !matches.length;
    const canStart = matches.length > 0;
    quizBtn.disabled = !canStart;
    reviewBtn.disabled = !canStart;
    actions.hidden = !view.searchQuery.trim();
    if (toggle) toggle.classList.toggle('has-dot', !!view.searchQuery.trim());
  };

  input.addEventListener('input', () => {
    view.searchQuery = input.value;
    draw(panel._searchToggle);
  });
  panel.append(
    h('div', { class: 'input-icon' }, icon('search'), input),
    status,
    results,
    actions,
  );
  panel._drawSearch = draw;
  return panel;
}

export default {
  id: 'flashcards',
  title: 'Flashcards',
  titleClickLabel: 'Back to all decks',
  // Clicking the card title leaves any review, quiz or Manage view and shows the deck list.
  onTitleClick({ refresh }) {
    Object.assign(view, sessionReset());
    refresh();
  },
  async render(el, ctx) {
    const [decks, cards] = await Promise.all([ctx.db.getAll('decks'), ctx.db.getAll('cards')]);
    const archived = await ensureArchivedDeck(ctx.db, decks);
    const activeDecks = decks.filter((d) => !isArchivedDeck(d));
    const listedDecks = visibleDecks(decks, cards);
    const now = Date.now();
    const allDue = dueCards(cards, now);
    const due = allDue.filter((c) => c.deckId !== archived.id);
    const go = patch => {
      if (view.allOpen && patch && patch.focus) modalFocus = patch.focus;
      Object.assign(view, patch);
      ctx.refresh();
    };

    view.displayPref = normalizeReviewDisplay(await ctx.db.getSetting('flashcards.reviewDisplay', 'single'));

    let weights = await ctx.db.getSetting('flashcards.weights', null);
    const deckIds = activeDecks.map(d => d.id);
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

    // kind: 'global' | 'deck' | 'quiz' | 'search-quiz' | 'search-review'.
    // All of them follow the "Start global review" layout setting.
    const startReview = (kind = 'global', deckId = null, cardIds = null, query = '') => {
      const display = view.displayPref;
      go({
        mode: 'review',
        sessionKind: kind,
        sessionDeckId: deckId,
        sessionCardIds: cardIds,
        sessionQuery: query,
        quizStats: isQuizKind(kind) ? { got: 0, missed: 0 } : null,
        revealed: false,
        tileFaceById: {},
        activeTileId: null,
        tileBatchCards: null,
        tileSaved: {},
        savingIds: {},
        tileUndo: {},
        heldGraded: [],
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
        view.queue = view.sessionKind === 'quiz' ? quizQueue(cards, view.sessionDeckId)
          : view.sessionKind === 'search-quiz' ? quizCards(cards, view.sessionCardIds)
            : view.sessionKind === 'deck' ? deckDueQueue(allDue, view.sessionDeckId)
              : view.sessionKind === 'search-review' ? searchReviewQueue(cards, view.sessionCardIds)
                : buildWeightedQueue(due, activeDecks, weights);
        view.quizTotal = view.queue.length;
        view.sessionStartedAt = view.sessionStartedAt || Date.now();
        if (!view.sessionDisplay) view.sessionDisplay = view.displayPref;
      }

      // Finished tile sessions keep their faded tiles on screen so a review can still be undone.
      const holdingReviewedTiles = view.sessionDisplay === 'tiles'
        && ((view.tileBatchCards || []).some((c) => view.tileSaved[c.id]) || (view.heldGraded || []).length > 0);
      if (!view.queue.length && !holdingReviewedTiles) {
        if (allModal) closeAllTiles(); // session finished while the "Open all" modal was open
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
        if (isQuizKind(view.sessionKind)) {
          const st = view.quizStats || { got: 0, missed: 0 };
          const deckId = view.sessionDeckId;
          const quizAgain = () => view.sessionKind === 'search-quiz'
            ? startReview('search-quiz', null, view.sessionCardIds, view.sessionQuery)
            : startReview('quiz', deckId);
          el.append(
            emptyState(view.quizTotal ? `You got ${st.got} of ${view.quizTotal}` : (view.sessionKind === 'search-quiz' ? 'No matching cards to quiz.' : 'This deck has no cards to quiz.'), 'party'),
            h('div', { class: 'review-cta quiz-done-actions' },
              h('button', { type: 'button', class: 'btn small primary', onclick: quizAgain }, icon('refresh'), 'Quiz again'),
              h('button', { type: 'button', class: 'btn small', onclick: () => go(sessionReset()) }, 'Done')));
          appendFlashKeyChrome(el);
          return;
        }
        el.append(
          emptyState(view.sessionKind === 'search-review' ? 'Search review complete!' : view.sessionKind === 'deck' ? sessionDeckName(decks) + ': all caught up!' : 'All caught up!', 'party'),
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

      // Esc ends the session, except while the "Open all" modal is open: then it only closes the modal.
      const endSession = () => {
        if (view.allOpen) { closeAllTiles(go); return; }
        view.queue = null;
        go(sessionReset());
      };

      const gradeCard = async (cardId, g) => {
        if (view.savingIds[cardId]) return;
        if (view.tileSaved[cardId]) return;
        const card = view.tileBatchCards?.find((c) => c.id === cardId) || view.queue.find((c) => c.id === cardId);
        if (!card) return;
        // Remember the card as it was before this rating, so Undo can restore it exactly.
        const qi = view.queue.findIndex((c) => c.id === cardId);
        const snapshot = {
          card: { ...card },
          laterIds: qi >= 0 ? view.queue.slice(qi + 1).map((c) => c.id) : [],
          quizStats: view.quizStats ? { ...view.quizStats } : null,
        };
        const inBatch = !!view.tileBatchCards?.some((c) => c.id === cardId);
        view.savingIds = { ...view.savingIds, [cardId]: true };
        try {
          if (isQuizKind(view.sessionKind)) view.quizStats = scoreQuiz(view.quizStats, g);
          else await ctx.db.put('cards', review(card, g, Date.now()));
          view.queue = removeCardFromQueue(view.queue, cardId);
          view.tileSaved = { ...view.tileSaved, [cardId]: true };
          view.tileUndo = { ...view.tileUndo, [cardId]: snapshot };
          if (!inBatch) view.heldGraded = [...(view.heldGraded || []).filter((c) => c.id !== cardId), snapshot.card];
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

      // Undo a tile's review: restore the pre-review card, put it back in the queue, and return the tile to its Rate page.
      const undoCard = async (cardId) => {
        const snap = view.tileUndo?.[cardId];
        if (!snap || !view.tileSaved[cardId] || view.savingIds[cardId]) return;
        view.savingIds = { ...view.savingIds, [cardId]: true };
        try {
          const restored = { ...snap.card };
          if (isQuizKind(view.sessionKind)) view.quizStats = snap.quizStats ? { ...snap.quizStats } : { got: 0, missed: 0 };
          else await ctx.db.put('cards', restored);
          view.queue = insertRestoredCard(view.queue, restored, snap.laterIds);
          if (view.tileBatchCards) view.tileBatchCards = view.tileBatchCards.map((c) => (c.id === cardId ? restored : c));
          view.heldGraded = (view.heldGraded || []).filter((c) => c.id !== cardId);
          const { [cardId]: _s, ...restSaved } = view.tileSaved;
          view.tileSaved = restSaved;
          const { [cardId]: _u, ...restUndo } = view.tileUndo;
          view.tileUndo = restUndo;
          view.reviewedCount = Math.max(0, (view.reviewedCount || 0) - 1);
          const { [cardId]: _v, ...restSaving } = view.savingIds;
          view.savingIds = restSaving;
          go({
            tileFaceById: { ...view.tileFaceById, [cardId]: TILE_FACES.indexOf('rate') },
            activeTileId: cardId,
            focus: `[data-card-id="${cardId}"] .tile-rate .grade`,
          });
        } catch (err) {
          const { [cardId]: _v, ...restSaving } = view.savingIds;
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
        renderTileReview(el, ctx, decks, go, gradeCard, endSession, undoCard);
        if (!view.queue.length) {
          // Every card is graded: show the result under the faded tiles, which keep their Undo buttons.
          if (isQuizKind(view.sessionKind)) {
            const st = view.quizStats || { got: 0, missed: 0 };
            el.append(h('p', { class: 'tiles-session-done', role: 'status' }, icon('party'),
              view.quizTotal ? `You got ${st.got} of ${view.quizTotal}` : (view.sessionKind === 'search-quiz' ? 'No matching cards to quiz.' : 'This deck has no cards to quiz.')));
          } else {
            el.append(h('p', { class: 'tiles-session-done', role: 'status' }, icon('party'),
              (view.sessionKind === 'search-review' ? 'Search review complete!' : view.sessionKind === 'deck' ? sessionDeckName(decks) + ': all caught up!' : 'All caught up!')
              + ' Reviewed this session: ' + (view.reviewedCount || 0) + '.'));
          }
        }
        syncAllTilesModal(decks, go, gradeCard, undoCard);
        appendFlashKeyChrome(el);
        if (view.focus) { if (!view.allOpen) focusLater(el, view.focus); view.focus = null; }
        return;
      }

      const card = view.queue[0] ?? null;
      const deck = decks.find(d => d.id === card.deckId);
      const grade = async g => {
        if (isQuizKind(view.sessionKind)) view.quizStats = scoreQuiz(view.quizStats, g);
        else await ctx.db.put('cards', review(card, g, Date.now()));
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
        sessionDisclosure(decks),
        h('div', { class: 'review' },
          h('div', { class: 'review-meta' },
            h('span', {}, deck ? deck.name : '–'),
            h('span', { class: 'pill' }, view.queue.length + ' left')),
          h('div', { class: 'flash' + (view.revealed ? ' is-revealed' : '') },
            h('div', { class: 'flash-front' }, card.front),
            view.revealed ? h('div', { class: 'flash-back' }, card.back) : null),
          view.revealed
            ? gradeButtons(grade)
            : flashActionButton('Show answer', 'Space', () => go({ revealed: true, focus: '.grade-good' }), 'btn primary show-answer', 'eye'),
          h('div', {}, flashActionButton('End session', 'Esc', endSession, 'btn link small end-session'))));
      appendFlashKeyChrome(el);
      if (view.focus) { focusLater(el, view.focus); view.focus = null; }
      return;
    }

    let closeDeckMenu = null;
    const deleteDeck = async (deck, deckCards) => {
      if (isArchivedDeck(deck)) return;
      const n = deckCards.length;
      if (!confirm(`Delete "${deck.name}" and its ${n} card${n === 1 ? '' : 's'}? This can't be undone.`)) return;
      for (const c of deckCards) await ctx.db.delete('cards', c.id);
      await ctx.db.delete('decks', deck.id);
      go(sessionReset());
    };

    if (view.mode === 'manage') {
      const deck = decks.find((d) => d.id === view.manageDeckId);
      if (!deck) { go(sessionReset()); return; }
      renderManage(el, ctx, deck, cards.filter((c) => c.deckId === deck.id), decks, now, go, deleteDeck);
      ctx.setTools(badge);
      syncFlashcardCardChrome(el, false);
      return;
    }

    const nameInput = h('input', { type: 'text', name: 'deck-name', placeholder: 'Deck name', 'aria-label': 'New deck name' });
    const addDeckForm = h('form', { class: 'form settings-panel', hidden: true,
      onsubmit: async e => {
        e.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return;
        const existing = decks.find((d) => d.name.toLowerCase() === name.toLowerCase());
        if (existing) { go({ ...sessionReset(), mode: 'manage', manageDeckId: existing.id }); return; }
        const id = uid();
        await ctx.db.put('decks', { id, name, createdAt: Date.now() });
        // Straight to Manage so the new deck can get its first cards.
        go({ ...sessionReset(), mode: 'manage', manageDeckId: id });
      } },
      field('Deck name', nameInput),
      h('div', { class: 'form-actions' },
        h('button', { type: 'submit', class: 'btn small primary' }, 'Create deck')));

    const sliderEls = new Map();

    function buildSliderRows() {
      sliderEls.clear();
      return activeDecks.map(d => {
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

    const canSearch = cards.length > 0 && listedDecks.length > 0;
    const searchPanel = canSearch ? buildSearchPanel(cards, decks, startReview) : null;
    const searchBtn = searchPanel
      ? panelToggle('search', view.searchQuery.trim() ? 'Search cards (on)' : 'Search cards', searchPanel,
        (open) => { view.searchOpen = open; },
        'flash-search-toggle' + (view.searchQuery.trim() ? ' has-dot' : ''))
      : null;
    if (searchPanel) {
      searchPanel._searchToggle = searchBtn;
      searchPanel._drawSearch(searchBtn);
    }

    ctx.setTools(...[badge, searchBtn,
      panelToggle('sliders', 'Review weights', weightsPanel),
      panelToggle('plus', 'New deck', addDeckForm)].filter(Boolean));

    syncFlashcardCardChrome(el, false);
    wireFlashcardKeys(el, {
      inReview: () => false,
      isRevealed: () => false,
      onReveal: () => {},
      onGrade: () => {},
      onEndSession: () => {},
      onStartReview: () => startReview(),
      shortcutsBlocked: () => view.displayMenuOpen,
    });

    if (!listedDecks.length) {
      el.append(addDeckForm, emptyState(
        'Create your first deck, then click it to add cards, review or quiz yourself.',
        'layers'));
      return;
    }

    el.append(
      addDeckForm,
      weightsPanel,
      ...(searchPanel ? [searchPanel] : []),
      renderReviewDisplayCta(el, ctx, due, () => startReview(), view.displayPref, go)
        ?? (() => {
          const nextDueAt = cards.filter((c) => c.deckId !== archived.id).reduce((min, c) => (c.due ?? 0) > now ? Math.min(min, c.due) : min, Infinity);
          return h('p', { class: 'caught-up' }, icon('check'),
            Number.isFinite(nextDueAt) ? 'All caught up! Next review in ' + timeUntil(nextDueAt - now) + '.' : 'All caught up across all decks.');
        })(),
      h('ul', { class: 'list deck-list' }, ...listedDecks.map(d => {
        const dc = cards.filter(c => c.deckId === d.id);
        const dd = allDue.filter(c => c.deckId === d.id).length;
        const w = weights[d.id] ?? 0;
        const openDeckMenu = (e) => {
          if (closeDeckMenu) { closeDeckMenu(); closeDeckMenu = null; return; }
          const btn = e.currentTarget;
          closeDeckMenu = openPopoverMenu(btn, [
            { label: dd ? `Review · ${dd} due` : 'Review · nothing due', icon: 'play', disabled: !dd, onclick: () => startReview('deck', d.id) },
            { label: dc.length ? `Quiz me · ${dc.length} card${dc.length === 1 ? '' : 's'}` : 'Quiz me · no cards yet', icon: 'book', disabled: !dc.length, onclick: () => startReview('quiz', d.id) },
            { label: 'Manage cards', icon: 'pencil', onclick: () => go({ ...sessionReset(), mode: 'manage', manageDeckId: d.id }) },
            ...(!isArchivedDeck(d) ? [{ label: 'Delete deck…', icon: 'trash', danger: true, onclick: () => deleteDeck(d, dc) }] : []),
          ].map((item) => ({ ...item, onclick: () => { closeDeckMenu = null; item.onclick(); } })));
          // Outside click / Esc close it inside openPopoverMenu; forget the handle then.
          const forget = () => { closeDeckMenu = null; };
          setTimeout(() => document.addEventListener('click', forget, { once: true, capture: true }), 0);
        };
        return h('li', { class: 'deck-row' + (isArchivedDeck(d) ? ' is-archived' : ''), dataset: { deckId: d.id } },
          h('button', {
            type: 'button', class: 'deck-row-btn', 'aria-haspopup': 'menu',
            'aria-label': `${d.name}: ${dc.length} cards, ${dd} due. Open deck menu`,
            onclick: openDeckMenu,
          },
          h('span', { class: 'grow deck-link' }, icon('layers'), h('span', {}, d.name)),
          h('span', { class: 'meta deck-list-meta' },
            dc.length + (dc.length === 1 ? ' card' : ' cards'),
            dd && !isArchivedDeck(d) ? h('span', { class: 'deck-due-pill' }, dd + ' due') : null),
          h('span', { class: 'deck-weight-badge' + (w === 0 ? ' is-off' : '') }, isArchivedDeck(d) ? 'Archived' : w === 0 ? 'off' : w + '%'),
          h('span', { class: 'deck-row-more', 'aria-hidden': 'true' }, icon('more'))));
      })));
    // While cards are due, the nudge sits between "Start global review" and the deck list.
    if (due.length) el.querySelector('.review-cta')?.after(dueNudgeLine(due, cards.filter((c) => c.deckId !== archived.id), now));
    appendFlashKeyChrome(el);
  },
};
