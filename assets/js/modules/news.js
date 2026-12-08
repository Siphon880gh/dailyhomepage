import { h, emptyState, settingsToggle, field, icon, disclosure } from '../dom.js';
import { timeSince } from '../lib/visits.js';

const PAGE_SIZE = 10;
const PINS_KEY = 'dh.news.pins';

function loadPins() {
  try {
    const all = JSON.parse(localStorage.getItem(PINS_KEY) || '[]');
    const now = Date.now();
    const valid = all.filter(p => !p.pinnedUntil || p.pinnedUntil > now);
    if (valid.length !== all.length) localStorage.setItem(PINS_KEY, JSON.stringify(valid));
    return valid;
  } catch { return []; }
}

function savePins(pins) {
  localStorage.setItem(PINS_KEY, JSON.stringify(pins));
}

function pinExpiry(p) {
  if (!p.pinnedUntil) return 'Permanent';
  const hrs = Math.round((p.pinnedUntil - Date.now()) / 3600000);
  return hrs > 0 ? `~${hrs}h left` : 'Expiring';
}

export default {
  id: 'news',
  title: 'News',
  async render(el, ctx) {
    const topic = await ctx.db.getSetting('news.topic', '');
    const input = h('input', { type: 'text', name: 'topic', value: topic, placeholder: 'Leave blank for top stories' });
    const settings = h('form', { class: 'form settings-panel news-settings', hidden: true, onsubmit: async (e) => {
      e.preventDefault();
      await ctx.db.setSetting('news.topic', input.value.trim());
      ctx.reload();
    } }, field('Topic', input), h('div', { class: 'form-actions' }, h('button', { type: 'submit', class: 'btn small primary' }, 'Show headlines')));
    ctx.setTools(h('span', { class: 'pill' }, topic || 'Top stories'), settingsToggle(settings, 'Change news topic'));

    const r = await ctx.api('api/news.php?topic=' + encodeURIComponent(topic));
    if (!r.ok) throw new Error(r.error || 'news unavailable');
    el.append(settings);
    if (!r.items.length) { el.append(emptyState(`No headlines for "${topic}". Try a broader topic.`, 'news')); return; }

    const now = Date.now();
    const pageCount = Math.min(3, Math.ceil(r.items.length / PAGE_SIZE));
    let page = 'p1';
    let pins = loadPins();
    let closeMenu = null;

    function doPinItem(it, duration) {
      pins = pins.filter(p => p.link !== it.link);
      pins.push({ title: it.title, link: it.link, source: it.source, published: it.published, pinnedAt: Date.now(), pinnedUntil: duration === '24h' ? Date.now() + 86400000 : null });
      savePins(pins);
    }

    function doUnpin(link) { pins = pins.filter(p => p.link !== link); savePins(pins); }

    const paginationEl = h('div', { class: 'news-pagination' });
    const bodyEl = h('div');

    function makeNewsItem(it, isPinItem = false) {
      const pinned = isPinItem || pins.some(p => p.link === it.link);
      const metaParts = [
        it.source,
        it.published ? timeSince(it.published, now) : '',
        page === 'pins' ? pinExpiry(it) : '',
      ].filter(Boolean);

      return h('li', { class: pinned && page !== 'pins' ? 'is-pinned' : '' },
        h('a', { class: 'headline', href: it.link, target: '_blank', rel: 'noopener' },
          h('span', { class: 'headline-title' }, it.title),
          h('span', { class: 'meta' }, metaParts.join(' · '))),
        h('div', { class: 'row-actions' },
          h('button', { type: 'button', class: 'btn icon-btn small pin-btn' + (pinned ? ' is-on' : ''), 'aria-label': pinned ? 'Unpin headline' : 'Pin headline', title: pinned ? 'Pinned' : 'Pin headline',
            onclick: (e) => { e.preventDefault(); e.stopPropagation(); showPinMenu(it, e.currentTarget, pinned); } },
            icon('star'))));
    }

    function renderPinsSection() {
      const shown = pins.slice(0, 2);
      const overflow = pins.length - 2;

      const pinsList = h('ul', { class: 'list headlines' }, ...shown.map(it => makeNewsItem(it, true)));

      const moreBtn = overflow > 0
        ? h('button', { type: 'button', class: 'news-more-pins', onclick: () => { page = 'pins'; redraw(); } },
            icon('star'), `${overflow} more pin${overflow > 1 ? 's' : ''} →`)
        : null;

      const timedPins = pins.filter(p => p.pinnedUntil);
      const expiryContent = timedPins.length
        ? h('div', { class: 'pin-expiry-panel' },
            ...timedPins.map(p => h('div', { class: 'pin-expiry-row' },
              h('span', { class: 'pin-expiry-title' }, p.title.length > 55 ? p.title.slice(0, 55) + '…' : p.title),
              h('span', { class: 'pin-expiry-time' }, pinExpiry(p)))))
        : h('p', { class: 'pin-expiry-panel pin-expiry-none' }, 'No expiring pins — all are permanent');

      return h('div', { class: 'news-pins-section' }, pinsList, moreBtn, disclosure('...', expiryContent));
    }

    function redraw() {
      if (page === 'pins' && pins.length <= 2) page = 'p1';

      const tabs = [];
      for (let i = 1; i <= pageCount; i++) {
        const id = 'p' + i;
        tabs.push(h('button', { type: 'button', class: 'news-page-btn' + (page === id ? ' is-active' : ''), onclick: () => { page = id; redraw(); } }, String(i)));
      }
      if (pins.length > 2) {
        tabs.push(h('button', { type: 'button', class: 'news-page-btn' + (page === 'pins' ? ' is-active' : ''), onclick: () => { page = 'pins'; redraw(); } }, `Pins ${pins.length}`));
      }
      paginationEl.hidden = tabs.length <= 1;
      paginationEl.replaceChildren(...tabs);

      if (page === 'pins') {
        const ul = h('ul', { class: 'list headlines' }, ...pins.map(it => makeNewsItem(it, true)));
        bodyEl.replaceChildren(ul);
        return;
      }

      const pageIdx = +page[1] - 1;
      const pinnedLinks = new Set(pins.map(p => p.link));
      let pageItems = r.items.slice(pageIdx * PAGE_SIZE, (pageIdx + 1) * PAGE_SIZE);
      if (page === 'p1') pageItems = pageItems.filter(it => !pinnedLinks.has(it.link));

      const children = [];
      if (page === 'p1' && pins.length > 0) children.push(renderPinsSection());
      children.push(h('ul', { class: 'list headlines' }, ...pageItems.map(it => makeNewsItem(it))));
      if (r.stale && page === 'p1') children.push(h('p', { class: 'meta updated' }, 'Offline. Showing saved headlines.'));
      bodyEl.replaceChildren(...children);
    }

    function showPinMenu(it, btn, pinned) {
      if (closeMenu) { closeMenu(); return; }

      const makeItem = (label, cb) => h('button', { type: 'button', class: 'pin-menu-item',
        onclick: () => { cb(); if (closeMenu) { closeMenu(); closeMenu = null; } redraw(); } }, label);

      const menuItems = pinned
        ? [makeItem('Unpin', () => doUnpin(it.link))]
        : [makeItem('Pin for 24 hours', () => doPinItem(it, '24h')), makeItem('Pin permanently', () => doPinItem(it, 'permanent'))];

      const menu = h('div', { class: 'pin-menu' }, ...menuItems);
      document.body.append(menu);

      const rect = btn.getBoundingClientRect();
      menu.style.top = (rect.bottom + 6) + 'px';
      menu.style.right = (window.innerWidth - rect.right) + 'px';

      const dismiss = (e) => {
        if (!menu.contains(e.target)) {
          menu.remove();
          closeMenu = null;
          document.removeEventListener('click', dismiss, true);
        }
      };
      closeMenu = () => { menu.remove(); closeMenu = null; document.removeEventListener('click', dismiss, true); };
      setTimeout(() => document.addEventListener('click', dismiss, true), 0);
    }

    el.append(bodyEl, paginationEl);
    redraw();
  },
};
