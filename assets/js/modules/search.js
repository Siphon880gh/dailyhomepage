import { h, icon, openPopoverMenu } from '../dom.js';
import {
  buildGoogleUrl, SEARCH_MODES, readSearchMode, writeSearchMode,
  queryNeedle, easeOutCubic, scrollDurationMs, SEARCH_HIT_MS,
} from '../lib/search.js';

// "/" anywhere outside a text field jumps to the search box (registered once).
let slashBound = false;
let scrollFrame = 0;
let hitTimer = 0;
let foundTimer = 0;

const SVG_NS = 'http://www.w3.org/2000/svg';

// Official Google "G" mark, used so the submit control reads as Google search.
function googleMark() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'search-google-g');
  svg.innerHTML = [
    '<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>',
    '<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>',
    '<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>',
    '<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>',
  ].join('');
  return svg;
}

function googleChip() {
  return h('span', { class: 'search-google-mark' }, googleMark());
}

function moduleCards() {
  return [...document.querySelectorAll('#grid > .card')].filter((c) => c.dataset.module !== 'search');
}

function visibleTextHit(root, needle) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const value = node.nodeValue;
      if (!value || !value.toLowerCase().includes(needle)) return NodeFilter.FILTER_SKIP;
      const el = node.parentElement;
      if (!el || el.closest('[hidden], .sr-only, script, style')) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const node = walker.nextNode();
  return node ? node.parentElement : null;
}

// Title / module id first, then the first matching text on the page, top to bottom.
export function findPageTarget(query) {
  const needle = queryNeedle(query);
  if (!needle) return null;
  const cards = moduleCards();
  for (const card of cards) {
    const title = (card.querySelector('.card-head h2')?.textContent || '').toLowerCase();
    const id = (card.dataset.module || '').toLowerCase();
    if (title.includes(needle) || id.includes(needle)) return card;
  }
  for (const card of cards) {
    const hit = visibleTextHit(card, needle);
    if (hit) return hit;
  }
  return null;
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function flashClass(el, cls, ms) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  return setTimeout(() => el.classList.remove(cls), ms);
}

function markHit(el) {
  const card = el.closest('.card') || el;
  document.querySelectorAll('.is-search-hit').forEach((n) => n.classList.remove('is-search-hit'));
  clearTimeout(hitTimer);
  hitTimer = flashClass(card, 'is-search-hit', SEARCH_HIT_MS);
}

function animateScrollTo(el) {
  const rect = el.getBoundingClientRect();
  const top = Math.max(0, window.scrollY + rect.top - 24);
  const start = window.scrollY;
  const delta = top - start;
  cancelAnimationFrame(scrollFrame);
  if (prefersReducedMotion() || Math.abs(delta) < 2) {
    window.scrollTo(0, top);
    return Promise.resolve();
  }
  const duration = scrollDurationMs(delta);
  const t0 = performance.now();
  return new Promise((resolve) => {
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      window.scrollTo(0, start + delta * easeOutCubic(t));
      if (t < 1) scrollFrame = requestAnimationFrame(tick);
      else resolve();
    };
    scrollFrame = requestAnimationFrame(tick);
  });
}

async function jumpToQuery(query, status, form) {
  const target = findPageTarget(query);
  if (!target) {
    status.textContent = 'No match on this page';
    return false;
  }
  status.textContent = '';
  clearTimeout(foundTimer);
  foundTimer = flashClass(form, 'is-found', SEARCH_HIT_MS);
  await animateScrollTo(target);
  markHit(target);
  return true;
}

export default {
  id: 'search',
  title: 'Search',
  defaultWide: true,
  async render(el) {
    let mode = readSearchMode();
    const spec = () => SEARCH_MODES[mode];

    const input = h('input', {
      type: 'search', name: 'q', class: 'grow search-input',
      placeholder: spec().placeholder, autocomplete: 'off',
      'aria-label': spec().ariaLabel, enterkeyhint: spec().enterkeyhint,
    });
    const lead = h('span', { class: 'search-icon' });
    const status = h('span', { class: 'sr-only', 'aria-live': 'polite' });
    const submitLabel = h('span', { class: 'search-submit-label' }, spec().submitLabel);
    const submit = h('button', { type: 'submit', class: 'search-submit' });
    const modeBtn = h('button', {
      type: 'button', class: 'search-mode',
      'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-label': 'Search mode',
    }, icon('chevronDown'));

    const applyMode = (next, { persist = false, focus = false } = {}) => {
      mode = persist ? writeSearchMode(next) : (next === 'modules' ? 'modules' : 'google');
      const m = spec();
      input.placeholder = m.placeholder;
      input.setAttribute('aria-label', m.ariaLabel);
      input.setAttribute('enterkeyhint', m.enterkeyhint);
      lead.replaceChildren(mode === 'google' ? googleMark() : icon('layout'));
      lead.classList.toggle('is-google', mode === 'google');
      submit.replaceChildren(
        mode === 'google' ? googleChip() : icon('layout'),
        submitLabel,
      );
      submitLabel.textContent = m.submitLabel;
      submit.setAttribute('aria-label', mode === 'google' ? 'Search Google' : 'Find on this page');
      modeBtn.setAttribute('aria-label', mode === 'google' ? 'Search mode: Google. Change search mode' : 'Search mode: modules. Change search mode');
      form.dataset.mode = mode;
      status.textContent = '';
      if (focus) setTimeout(() => input.focus(), 0);
    };

    const form = h('form', {
      class: 'search-form', id: 'search-form', role: 'search',
      onsubmit: async (e) => {
        e.preventDefault();
        if (mode === 'google') {
          const url = buildGoogleUrl(input.value);
          if (!url) { input.focus(); return; }
          window.open(url, '_blank', 'noopener');
          input.value = '';
          return;
        }
        if (!queryNeedle(input.value)) { input.focus(); return; }
        const found = await jumpToQuery(input.value, status, form);
        if (found) input.value = '';
        else {
          form.classList.remove('is-miss');
          void form.offsetWidth;
          form.classList.add('is-miss');
          input.focus();
        }
      },
    },
    lead,
    input,
    h('kbd', { class: 'search-kbd', title: 'Press / to search' }, '/'),
    status,
    h('div', { class: 'search-combo' },
      submit,
      h('span', { class: 'search-combo-sep', 'aria-hidden': 'true' }),
      modeBtn));

    let closeModeMenu = null;
    const setModeMenuOpen = (open) => modeBtn.setAttribute('aria-expanded', String(open));
    modeBtn.addEventListener('click', () => {
      if (closeModeMenu) {
        closeModeMenu();
        return;
      }
      setModeMenuOpen(true);
      const close = openPopoverMenu(modeBtn, [
        { label: 'Google', icon: 'search', onclick: () => applyMode('google', { persist: true, focus: true }) },
        { label: 'Modules', icon: 'layout', onclick: () => applyMode('modules', { persist: true, focus: true }) },
      ]);
      const menu = document.querySelector('.popover-menu');
      closeModeMenu = () => {
        close();
        closeModeMenu = null;
        setModeMenuOpen(false);
      };
      const obs = new MutationObserver(() => {
        if (menu && menu.isConnected) return;
        closeModeMenu = null;
        setModeMenuOpen(false);
        obs.disconnect();
      });
      obs.observe(document.body, { childList: true });
    });

    applyMode(mode);
    el.append(form);
    if (!slashBound) {
      slashBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        const q = document.querySelector('#search-form input[name="q"]');
        if (q) { e.preventDefault(); q.focus(); }
      });
    }
    setTimeout(() => input.focus(), 0);
  },
};
