// Keyboard shortcuts for flashcard review (global + per-deck tiles).
import { h, icon } from '../dom.js';

const HOME_SHORTCUTS = [
  { keys: ['R'], label: 'Start review', control: '.start-review' },
];

const REVIEW_SHORTCUTS = [
  { keys: ['Space'], label: 'Show answer', control: '.show-answer', visible: (s) => !s.revealed },
  { keys: ['1'], label: 'Again', control: '.grade-again', visible: (s) => s.revealed },
  { keys: ['2'], label: 'Hard', control: '.grade-hard', visible: (s) => s.revealed },
  { keys: ['3'], label: 'Good', control: '.grade-good', visible: (s) => s.revealed },
  { keys: ['4'], label: 'Easy', control: '.grade-easy', visible: (s) => s.revealed },
  { keys: ['←', '→'], label: 'Previous / next side', control: null, visible: (s) => !!s.tiles },
  { keys: ['Esc'], label: 'End session', control: '.end-session' },
];

const binders = new WeakMap();
const hintRegs = new Set();
let modifierBound = false;

export function shortcutsForMode(mode) {
  return mode === 'review' ? REVIEW_SHORTCUTS : HOME_SHORTCUTS;
}

function isMapped(rootEl, row, viewState) {
  if (row.visible && !row.visible(viewState)) return false;
  if (!row.control) return false;
  const el = rootEl.querySelector(row.control);
  if (!el || el.disabled || el.hidden) return false;
  return el.offsetParent !== null || rootEl.contains(el);
}

export function unmappedShortcuts(rootEl, mode, viewState = {}) {
  const state = { revealed: false, ...viewState };
  return shortcutsForMode(mode).filter((row) => !isMapped(rootEl, row, state));
}

export function shortcutHint(key) {
  return h('kbd', { class: 'shortcut-hint', 'aria-hidden': 'true' }, key);
}

/** Label + optional leading icon + shortcut badge (visible while Alt/⌥ is held). */
export function flashActionButton(label, shortcutKey, onclick, cls, iconName = null) {
  const parts = iconName
    ? [icon(iconName), h('span', { class: 'btn-label' }, label)]
    : [h('span', { class: 'btn-label' }, label)];
  if (shortcutKey) parts.push(shortcutHint(shortcutKey));
  return h('button', { type: 'button', class: cls, onclick }, ...parts);
}

function modifierLabel() {
  try {
    return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌥ Option' : 'Alt';
  } catch (e) {
    return 'Alt';
  }
}

export function flashKeysNote() {
  return h('p', { class: 'flash-keys-note', role: 'note' },
    'Hold ', h('kbd', {}, modifierLabel()), ' to see keyboard shortcuts');
}

export function flashKeysPopover() {
  return h('div', {
    class: 'flash-keys-popover',
    role: 'tooltip',
    'aria-label': 'Additional keyboard shortcuts',
    'aria-hidden': 'true',
  });
}

export function syncFlashKeyHints(rootEl, mode, viewState = {}) {
  const popover = rootEl.querySelector('.flash-keys-popover');
  if (!popover) return;
  const card = rootEl.closest('.card');
  const moduleActive = card && (
    card.classList.contains('is-flash-review')
    || card.matches(':hover')
    || card.contains(document.activeElement)
  );
  const showHints = document.body.classList.contains('is-key-hints') && moduleActive;
  const overflow = showHints ? unmappedShortcuts(rootEl, mode, viewState) : [];
  popover.replaceChildren();
  if (!overflow.length) {
    popover.setAttribute('aria-hidden', 'true');
    popover.classList.remove('has-items');
    return;
  }
  popover.setAttribute('aria-hidden', 'false');
  popover.classList.add('has-items');
  popover.append(h('ul', { class: 'flash-keys-list' },
    ...overflow.map((row) => h('li', {},
      h('span', { class: 'flash-keys-label' }, row.label),
      h('span', { class: 'flash-keys-kbd' }, ...row.keys.flatMap((k, i) => {
        const parts = [h('kbd', {}, k)];
        if (i < row.keys.length - 1) parts.push(document.createTextNode(' '));
        return parts;
      }))))));
}

function syncAllFlashKeyHints() {
  for (const reg of hintRegs) {
    if (reg.rootEl.isConnected) syncFlashKeyHints(reg.rootEl, reg.mode, reg.getViewState());
  }
}

/** Append compact note + popover shell; call once per module render. */
export function appendFlashKeyChrome(parent) {
  parent.append(flashKeysNote(), flashKeysPopover());
}

export function ensureShortcutHintModifier() {
  if (modifierBound) return;
  modifierBound = true;
  const MODIFIER_CLASS = 'is-key-hints';
  const on = () => { document.body.classList.add(MODIFIER_CLASS); syncAllFlashKeyHints(); };
  const off = () => { document.body.classList.remove(MODIFIER_CLASS); syncAllFlashKeyHints(); };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Alt' && !typingTarget(document.activeElement)) on();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Alt') off();
  });
  window.addEventListener('blur', off);
}

function typingTarget(el) {
  return el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

// Rate-page keyboard highlight: card id -> index of the highlighted rating button.
const ratePick = new Map();

// The tile for a card that is showing its Rate page. While the "Open all" modal is open, use its copy.
function rateTileFor(id) {
  const sel = '.review-tile.is-face-rate[data-card-id="' + CSS.escape(String(id)) + '"]';
  const modal = document.querySelector('dialog.tiles-modal[open]');
  return (modal || document).querySelector(sel);
}

function rateButtons(tile) {
  return [...tile.querySelectorAll('.tile-rate button.grade')].filter((b) => !b.disabled);
}

// Default rating on a tile's Rate page: the primary button (Good for flashcards, Got it for quizzes).
function defaultRateIndex(buttons) {
  const i = buttons.findIndex((b) => b.classList.contains('primary'));
  return i >= 0 ? i : 0;
}

// Every tile showing its Rate page starts with the default rating highlighted, so Enter submits it right away.
function preselectDefaultRatings() {
  for (const tile of document.querySelectorAll('.review-tile.is-face-rate[data-card-id]')) {
    const id = tile.dataset.cardId;
    if (ratePick.has(id)) continue;
    const buttons = rateButtons(tile);
    if (!buttons.length) continue;
    ratePick.set(id, defaultRateIndex(buttons));
  }
}

function paintRatePicks() {
  preselectDefaultRatings();
  for (const b of document.querySelectorAll('.tile-rate button.grade.is-rate-selected')) {
    b.classList.remove('is-rate-selected');
  }
  for (const [id, idx] of ratePick) {
    const tile = rateTileFor(id);
    if (!tile) continue;
    const btn = rateButtons(tile)[idx];
    if (btn) btn.classList.add('is-rate-selected');
  }
}

// Tiles re-render after stepping or grading, so put the highlight back on the new buttons.
let rateObserver = null;
function watchRatePicks() {
  if (rateObserver) return;
  rateObserver = new MutationObserver(() => {
    preselectDefaultRatings();
    if (ratePick.size) paintRatePicks();
  });
  rateObserver.observe(document.body, { childList: true, subtree: true });
}

function keyToken(e) {
  if (e.key === ' ' || e.code === 'Space') return 'Space';
  if (e.key === 'Enter') return 'Enter';
  if (e.key === 'Escape') return 'Esc';
  if (e.key === 'ArrowLeft') return 'Left';
  if (e.key === 'ArrowRight') return 'Right';
  if (/^[1-4]$/.test(e.key)) return e.key;
  if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) return e.key.toLowerCase();
  return '';
}

/** @deprecated Use flashKeysNote + flashKeysPopover */
export function flashKeysLegend(mode) {
  const rows = shortcutsForMode(mode);
  return h('div', { class: 'flash-keys', role: 'note' },
    h('span', { class: 'flash-keys-title' }, 'Shortcuts'),
    h('span', { class: 'flash-keys-modifier' }, 'Hold ', h('kbd', {}, modifierLabel()), ' for hints on buttons'),
    h('ul', { class: 'flash-keys-list' },
      ...rows.map((row) => h('li', {},
        h('span', { class: 'flash-keys-label' }, row.label),
        h('span', { class: 'flash-keys-kbd' }, ...row.keys.flatMap((k, i) => {
          const parts = [h('kbd', {}, k)];
          if (i < row.keys.length - 1) parts.push(document.createTextNode(' '));
          return parts;
        }))))));
}

export function syncFlashcardCardChrome(rootEl, inReview) {
  const apply = () => {
    const card = rootEl.closest('.card');
    if (card) card.classList.toggle('is-flash-review', !!inReview);
    return !!card;
  };
  // Not mounted yet during render: apply once the shell attaches it.
  if (!apply()) requestAnimationFrame(apply);
}

function registerHintRoot(rootEl, getMode, getViewState) {
  const existing = [...hintRegs].find((r) => r.rootEl === rootEl);
  if (existing) hintRegs.delete(existing);
  const reg = {
    rootEl,
    get mode() { return getMode(); },
    getViewState,
  };
  hintRegs.add(reg);
  syncFlashKeyHints(rootEl, getMode(), getViewState());
  return reg;
}

export function wireFlashcardKeys(rootEl, {
  inReview, isRevealed, onReveal, onGrade, onEndSession, onStartReview,
  shortcutsBlocked = () => false,
  tileMode = () => false,
  activeCardId = () => null,
  isCardRevealed = () => false,
  onRevealCard = () => {},
  onGradeCard = () => {},
  onStepCard = () => {},
}) {
  ensureShortcutHintModifier();
  const prev = binders.get(rootEl);
  if (prev) {
    prev.abort();
    const oldReg = [...hintRegs].find((r) => r.rootEl === rootEl);
    if (oldReg) hintRegs.delete(oldReg);
  }
  const ac = new AbortController();
  binders.set(rootEl, ac);
  watchRatePicks();
  requestAnimationFrame(() => paintRatePicks());

  const getMode = () => (inReview() ? 'review' : 'home');
  const getViewState = () => {
    if (tileMode() && activeCardId()) {
      return { revealed: isCardRevealed(activeCardId()), tiles: true };
    }
    return { revealed: isRevealed() };
  };
  registerHintRoot(rootEl, getMode, getViewState);

  // The shell renders into a detached element and mounts it afterwards, so look the card up per event.
  let mounted = false;
  requestAnimationFrame(() => { if (rootEl.isConnected) mounted = true; });
  const moduleActive = () => {
    const card = rootEl.closest('.card');
    return !!card && (card.classList.contains('is-flash-review') || card.matches(':hover') || card.contains(document.activeElement));
  };

  window.addEventListener('keydown', (e) => {
    // Each render makes a new root; listeners from replaced renders retire themselves here.
    if (!rootEl.isConnected) {
      if (mounted) ac.abort();
      return;
    }
    mounted = true;
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (typingTarget(document.activeElement)) return;
    if (!moduleActive()) return;
    if (shortcutsBlocked()) return;

    const tok = keyToken(e);
    if (!tok) return;

    if (inReview()) {
      if (tileMode()) {
        const id = activeCardId();
        if (!id) return;
        // On the Rate page, Shift+Left / Shift+Right move a highlight across the ratings and Enter confirms it.
        const rateTile = rateTileFor(id);
        if (rateTile && e.shiftKey && (tok === 'Left' || tok === 'Right')) {
          const buttons = rateButtons(rateTile);
          if (buttons.length) {
            e.preventDefault();
            e.stopPropagation();
            const n = buttons.length;
            const cur = ratePick.has(id) ? ratePick.get(id) : null;
            const next = cur == null || cur >= n
              ? (tok === 'Right' ? 0 : n - 1)
              : (cur + (tok === 'Right' ? 1 : -1) + n) % n;
            ratePick.set(id, next);
            watchRatePicks();
            paintRatePicks();
          }
          return;
        }
        if (rateTile && tok === 'Enter' && !e.shiftKey) {
          const buttons = rateButtons(rateTile);
          const btn = buttons[ratePick.has(id) ? ratePick.get(id) : defaultRateIndex(buttons)];
          if (btn) {
            e.preventDefault();
            e.stopPropagation();
            ratePick.delete(id);
            btn.click();
            return;
          }
        }
        if (tok === 'Space' || tok === 'Enter') {
          // A focused button (chevron, grade) keeps its own Space/Enter press.
          if (document.activeElement?.tagName === 'BUTTON') return;
          e.preventDefault();
          onRevealCard(id);
          return;
        }
        if (tok === 'Left' || tok === 'Right') {
          e.preventDefault();
          onStepCard(id, tok === 'Left' ? -1 : 1);
          return;
        }
        if (isCardRevealed(id) && /^[1-4]$/.test(tok)) {
          e.preventDefault();
          const grades = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
          onGradeCard(id, grades[tok]);
          return;
        }
        if (tok === 'Esc') {
          e.preventDefault();
          onEndSession();
        }
        return;
      }
      if (tok === 'Space' || tok === 'Enter') {
        if (!isRevealed()) { e.preventDefault(); onReveal(); }
        return;
      } else if (isRevealed() && /^[1-4]$/.test(tok)) {
        e.preventDefault();
        const grades = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
        onGrade(grades[tok]);
        return;
      }
      if (tok === 'Esc') {
        e.preventDefault();
        onEndSession();
      }
      return;
    }

    if (tok === 'r' && typeof onStartReview === 'function') {
      const btn = rootEl.querySelector('.start-review');
      if (btn && !btn.disabled) {
        e.preventDefault();
        onStartReview();
      }
    }
  }, { capture: true, signal: ac.signal });
}