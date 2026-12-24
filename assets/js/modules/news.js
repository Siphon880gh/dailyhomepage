import { h, emptyState, settingsToggle, field, icon, iconButton, disclosure, openPopoverMenu, openPopover } from '../dom.js';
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

// What the pin-type popover says: kind of pin, plus when it ends or when it was made.
function pinTypeDetails(p) {
  const when = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  if (!p.pinnedUntil) {
    return { kind: 'permanent', title: 'Permanent pin', detail: p.pinnedAt ? 'Pinned ' + when(p.pinnedAt) + ' · stays until you unpin it' : 'Stays until you unpin it' };
  }
  return { kind: 'temporary', title: '24-hour pin', detail: pinExpiry(p) + ' · ends ' + when(p.pinnedUntil) };
}

function pinExpiry(p) {
  if (!p.pinnedUntil) return 'Permanent';
  const hrs = Math.round((p.pinnedUntil - Date.now()) / 3600000);
  return hrs > 0 ? `~${hrs}h left` : 'Expiring';
}


// ---- Thumbnails -------------------------------------------------------------
// Tile for a story: the article image, or the publisher favicon centered in a neutral tile.
// On image error, swap to the favicon tile.
function thumbTile(it, cls) {
  const tile = h('span', { class: 'news-thumb ' + cls, 'aria-hidden': 'true' });
  const showIcon = () => {
    tile.classList.add('is-icon');
    tile.classList.remove('has-image');
    tile.replaceChildren(it.sourceIcon
      ? h('img', { src: it.sourceIcon, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
      : h('span', { class: 'news-thumb-letter' }, (it.source || '?').trim().charAt(0).toUpperCase()));
  };
  if (it.image) {
    tile.classList.add('has-image');
    tile.append(h('img', {
      src: it.image, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer',
      onerror: showIcon,
    }));
  } else {
    showIcon();
  }
  attachPreview(tile, it);
  return tile;
}


// ---- Hover preview ----------------------------------------------------------
// Hovering a real image thumbnail (not a favicon tile) shows a larger 16:9 preview beside it
// after a short delay. Skipped on touch devices, where tapping opens the article.
const PREVIEW_DELAY = 150;
const canHover = () => window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
let previewEl = null;
let previewTimer = null;

function hidePreview() {
  clearTimeout(previewTimer);
  previewTimer = null;
  if (previewEl) previewEl.remove();
  previewEl = null;
}

function showPreview(tile, src) {
  hidePreview();
  previewEl = h('div', { class: 'news-preview', 'aria-hidden': 'true' },
    h('img', { src, alt: '', referrerpolicy: 'no-referrer' }));
  (tile.closest('dialog[open]') || document.body).append(previewEl);
  const r = tile.getBoundingClientRect();
  const margin = 8;
  const w = previewEl.offsetWidth;
  const hgt = previewEl.offsetHeight;
  let left = r.right + margin;
  if (left + w + margin > window.innerWidth) left = r.left - margin - w;
  left = Math.min(Math.max(margin, left), window.innerWidth - w - margin);
  let top = r.top + r.height / 2 - hgt / 2;
  top = Math.min(Math.max(margin, top), window.innerHeight - hgt - margin);
  previewEl.style.left = left + 'px';
  previewEl.style.top = top + 'px';
}

function attachPreview(tile, it) {
  tile.addEventListener('mouseenter', () => {
    if (!canHover() || !tile.classList.contains('has-image')) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => { if (tile.isConnected) showPreview(tile, it.image); }, PREVIEW_DELAY);
  });
  tile.addEventListener('mouseleave', hidePreview);
}


// Pin popover for a pinned story: current type, a switch to the other type (with an inline
// confirm step) and Unpin. `pin` is the stored pin; `onSwitch(kind)` / `onUnpin()` do the change.
function pinPopoverContent(pin, { onSwitch, onUnpin }) {
  const info = pinTypeDetails(pin);
  const temporary = info.kind === 'temporary';
  const target = temporary ? 'permanent' : '24h';
  const targetLabel = temporary ? 'permanent' : '24h';
  const hrs = temporary ? Math.max(1, Math.round((pin.pinnedUntil - Date.now()) / 3600000)) : 0;
  const status = temporary ? `Pinned for 24h · expires in ${hrs}h` : 'Pinned permanently';
  const root = h('div', { class: 'pin-pop' });
  const closeAll = () => { if (root._close) root._close(); };

  function mainView() {
    root.replaceChildren(
      h('p', { class: 'pin-type-title' }, icon(temporary ? 'clock' : 'star'), status),
      h('p', { class: 'pin-type-detail' }, info.detail),
      h('div', { class: 'pin-pop-actions' },
        h('button', { type: 'button', class: 'btn small pin-pop-switch', onclick: confirmView }, `Switch to ${targetLabel}`),
        h('button', { type: 'button', class: 'btn small pin-pop-unpin', onclick: () => { onUnpin(); closeAll(); } }, 'Unpin')));
  }
  function confirmView() {
    const confirm = h('button', { type: 'button', class: 'btn small primary pin-pop-confirm', onclick: () => { onSwitch(target); closeAll(); } }, 'Confirm');
    root.replaceChildren(
      h('p', { class: 'pin-pop-question' }, `Switch this pin to ${targetLabel}?`),
      ...(target === '24h' ? [h('p', { class: 'pin-type-detail' }, 'Starts a new 24-hour timer from now.')] : []),
      h('div', { class: 'pin-pop-actions' },
        confirm,
        h('button', { type: 'button', class: 'btn small pin-pop-cancel', onclick: mainView }, 'Cancel')));
    confirm.focus({ preventScroll: true });
  }
  mainView();
  return root;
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
    for (const old of document.querySelectorAll('dialog.news-modal')) { old.close(); old.remove(); }
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-modal');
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

    // Change a pin's type. Switching to 24h starts a fresh 24-hour timer from now.
    function doSwitchPin(link, kind) {
      pins = pins.map(p => p.link === link ? { ...p, pinnedUntil: kind === '24h' ? Date.now() + 86400000 : null } : p);
      savePins(pins);
    }

    function openPinPopover(pin, anchor, point = null) {
      const content = pinPopoverContent(pin, {
        onSwitch: (kind) => { doSwitchPin(pin.link, kind); redraw(); },
        onUnpin: () => { doUnpin(pin.link); redraw(); },
      });
      content._close = openPopover(anchor, [content], { label: 'Pin options', className: 'pin-type-popover', point });
    }

    const paginationEl = h('div', { class: 'news-pagination' });
    const bodyEl = h('div');

    function makeNewsItem(it, isPinItem = false, inModal = false) {
      const pinned = isPinItem || pins.some(p => p.link === it.link);
      const metaParts = [
        it.source,
        it.published ? timeSince(it.published, now) : '',
        (inModal ? isPinItem : page === 'pins') ? pinExpiry(it) : '',
      ].filter(Boolean);

      // Pinned tiles: only the title is the link, so the rest of the tile can be clicked to see the pin type.
      const pinInfo = isPinItem ? pinTypeDetails(it) : null;
      const showPinType = (e) => {
        if (e.target.closest('a, button') || String(window.getSelection?.() || '')) return;
        openPinPopover(it, e.currentTarget, { x: e.clientX, y: e.clientY });
      };

      return h('li', {
        class: [pinned && (inModal || page !== 'pins') ? 'is-pinned' : '', isPinItem ? 'is-pin-tile' : ''].filter(Boolean).join(' '),
        title: pinInfo ? pinInfo.title + ' (click for details)' : null,
        onclick: pinInfo ? showPinType : null,
      },
        !isPinItem ? thumbTile(it, 'news-thumb-square') : null,
        isPinItem
          ? h('div', { class: 'headline' },
            h('a', { class: 'headline-link', href: it.link, target: '_blank', rel: 'noopener' }, h('span', { class: 'headline-title' }, it.title)),
            h('span', { class: 'meta' }, h('span', { class: 'pin-kind is-' + pinInfo.kind }, pinInfo.kind === 'permanent' ? 'Permanent' : '24h'), ...metaParts.flatMap((m) => [' · ', m])))
          : h('a', { class: 'headline', href: it.link, target: '_blank', rel: 'noopener' },
            h('span', { class: 'headline-title' }, it.title),
            h('span', { class: 'meta' }, metaParts.join(' · '))),
        h('div', { class: 'row-actions' },
          h('button', { type: 'button', class: 'btn icon-btn small pin-btn' + (pinned ? ' is-on' : ''), 'aria-label': pinned ? 'Unpin headline' : 'Pin headline', title: pinned ? 'Pinned' : 'Pin headline',
            onclick: (e) => {
              e.preventDefault(); e.stopPropagation();
              const pin = pins.find(p => p.link === it.link);
              if (pin) openPinPopover(pin, e.currentTarget); else showPinMenu(it, e.currentTarget, pinned);
            } },
            icon(pinned && pins.find(p => p.link === it.link)?.pinnedUntil ? 'clock' : 'star'))));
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
        renderModal();
        return;
      }

      const pageIdx = +page[1] - 1;
      const pinnedLinks = new Set(pins.map(p => p.link));
      let pageItems = r.items.slice(pageIdx * PAGE_SIZE, (pageIdx + 1) * PAGE_SIZE);
      if (page === 'p1') pageItems = pageItems.filter(it => !pinnedLinks.has(it.link));

      const children = [];
      if (page === 'p1' && pins.length > 0) children.push(renderPinsSection());
      // Every story uses the same square thumbnail beside the title.
      children.push(h('ul', { class: 'list headlines has-thumbs' }, ...pageItems.map(it => makeNewsItem(it))));
      if (r.stale && page === 'p1') children.push(h('p', { class: 'meta updated' }, 'Offline. Showing saved headlines.'));
      bodyEl.replaceChildren(...children);
      renderModal();
    }

    function showPinMenu(it, btn, pinned) {
      if (closeMenu) { closeMenu(); closeMenu = null; return; }
      const items = pinned
        ? [{ label: 'Unpin', onclick: () => doUnpin(it.link) }]
        : [{ label: 'Pin for 24 hours', onclick: () => doPinItem(it, '24h') }, { label: 'Pin permanently', onclick: () => doPinItem(it, 'permanent') }];
      closeMenu = openPopoverMenu(btn, items.map((item) => ({
        ...item,
        onclick: () => { item.onclick(); redraw(); },
      })));
    }


    // "Show all" modal: every pinned story, then every headline, in a large scrollable dialog.
    // Lives on <body> like the flashcards "Open all" modal.
    let newsModal = null; // { dialog, body }
    function closeNewsModal() {
      if (!newsModal) return;
      const { dialog } = newsModal;
      newsModal = null;
      dialog.close();
      dialog.remove();
      if (!document.querySelector('dialog[open]')) document.body.classList.remove('has-modal');
      const opener = el.querySelector('.news-show-all');
      if (opener) opener.focus({ preventScroll: true });
    }

    function modalSection(title, count, list) {
      return h('section', { class: 'news-modal-section' },
        h('h3', { class: 'news-modal-heading' }, title + ' ', h('span', { class: 'news-modal-count' }, String(count))),
        list);
    }

    function renderModal() {
      if (!newsModal) return;
      const body = newsModal.body;
      const top = body.scrollTop;
      const focusLink = document.activeElement && body.contains(document.activeElement)
        ? document.activeElement.closest('li')?.querySelector('a.headline, a.headline-link')?.getAttribute('href') : null;
      const sections = [];
      if (pins.length) {
        sections.push(modalSection('Pinned', pins.length, h('ul', { class: 'list headlines' }, ...pins.map(it => makeNewsItem(it, true, true)))));
      }
      sections.push(modalSection('All news', r.items.length, h('ul', { class: 'list headlines has-thumbs' }, ...r.items.map(it => makeNewsItem(it, false, true)))));
      body.replaceChildren(...sections);
      body.scrollTop = top;
      // After pinning or unpinning, keep focus on the same story's link when it is still listed.
      if (focusLink) {
        const link = [...body.querySelectorAll('a.headline, a.headline-link')].find(a => a.getAttribute('href') === focusLink);
        if (link) link.focus({ preventScroll: true });
      }
    }

    function openNewsModal() {
      if (newsModal) return;
      const body = h('div', { class: 'news-modal-body' });
      const dialog = h('dialog', {
        class: 'news-modal', 'aria-labelledby': 'news-modal-title',
        // A click on the backdrop lands on the <dialog> itself; clicks inside land on its children.
        onclick: (e) => { if (e.target === dialog) closeNewsModal(); },
        oncancel: (e) => { e.preventDefault(); closeNewsModal(); },
      },
      h('div', { class: 'news-modal-panel' },
        h('div', { class: 'news-modal-head' },
          h('h2', { class: 'news-modal-title', id: 'news-modal-title' }, 'News'),
          iconButton('x', 'Close all news', () => closeNewsModal(), 'news-modal-close')),
        body));
      document.body.append(dialog);
      dialog.showModal();
      document.body.classList.add('has-modal');
      newsModal = { dialog, body };
      renderModal();
      dialog.querySelector('.news-modal-close').focus({ preventScroll: true });
    }

    const showAllBtn = h('button', { type: 'button', class: 'btn small news-show-all', 'aria-haspopup': 'dialog', onclick: openNewsModal },
      'Show all', h('span', { class: 'news-show-all-count' }, ' (' + r.items.length + ')'));
    el.append(bodyEl, h('div', { class: 'news-footer' }, paginationEl, showAllBtn));
    redraw();
  },
};
