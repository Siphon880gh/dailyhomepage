// Connection lines between module cards.
// An SVG overlay over the grid draws one line per saved pair, routed from the cards' real
// positions. In Customize, cards show edge dots (drag from one onto another card to connect),
// a "Connect…" picker for keyboard use, and clicking a line selects it for deletion.
import { h, icon, openPopoverMenu, openPopover } from './dom.js';
import { routeAround, roundedPath, pointsToPath, addConnection, removeConnection, hasConnection,
  LINE_COLORS, DEFAULT_LINE_COLOR, colorOf, setConnectionColor, recolorConnections, setLegendName, moveLegendName, connectionChains, stepShownIndex, LEGEND_NAME_MAX,
  chainKey, orderChains, moveChainInOrder,
  isStandalone, isSoloGroup, addSoloGroup, removeSoloGroup, setSoloGroupColor } from './lib/connections.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIDES = ['top', 'right', 'bottom', 'left'];

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function createConnections({ grid, getConnections, setConnections, isCustomizing, titleOf, getLegend = () => ({}), setLegend = () => {}, getSoloGroups = () => [], setSoloGroups = () => {}, getChainOrder = () => [], setChainOrder = () => {} }) {
  // Visible strokes sit behind the cards (cards have opaque backgrounds), so a line can never
  // draw over card content. Hit areas, the preview and the delete button live in a top layer.
  const svg = svgEl('svg', { class: 'conn-svg', 'aria-hidden': 'true' });
  const layer = h('div', { class: 'conn-layer conn-layer-back' }, svg);
  const hitSvg = svgEl('svg', { class: 'conn-svg', 'aria-hidden': 'true' });
  const hitLayer = h('div', { class: 'conn-layer conn-layer-front' }, hitSvg);
  document.body.append(layer, hitLayer);

  let selected = null; // key 'a|b' of the selected line
  let solo = null; // module id in the only chain to draw (other cards fade out); null draws every line
  let closeColor = null; // color palette popped over a chain bubble
  let highlight = null; // { key }, { color } or { keys }: emphasize matching lines (hovering a Lines panel row or a legend chain)
  const bar = document.getElementById('customize-bar');
  // Legend editor: a floating button at the bottom right, shown whenever a line is on screen.
  // The popover renames colors, recolors each line, and shows one chain or all of them.
  const legendEl = h('div', { class: 'line-legend' });
  const legendBtn = h('button', {
    type: 'button', class: 'btn line-legend-toggle', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    'aria-label': 'Line legend', title: 'Line legend', hidden: true,
  }, icon('link'));
  document.body.append(legendBtn);
  let closeLegend = null;
  legendBtn.addEventListener('click', () => {
    if (legendBtn.getAttribute('aria-expanded') === 'true') return; // the open popover closes itself on this click
    drawLegend();
    closeLegend = openPopover(legendBtn, legendEl, { label: 'Line legend', className: 'line-legend-popover' });
  });
  // Lines panel (Customize): colors per connection and legend names. Sits right after the Customize bar.
  const panel = h('section', { class: 'lines-panel', 'aria-label': 'Lines', hidden: true });
  bar.parentNode.insertBefore(panel, bar.nextSibling);
  let panelOpen = false;
  let drag = null; // { from, pointerId, x0, y0, preview, target }
  const CLICK_SLOP = 4; // px a pointer may move and still count as a click on a connector dot
  let frame = 0;
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

  const cards = () => [...grid.querySelectorAll(':scope > .card[data-module]')];
  const cardOf = (id) => grid.querySelector(':scope > .card[data-module="' + CSS.escape(id) + '"]');

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; draw(); });
  }

  // Follow FLIP / entrance animations: redraw every frame while any card is animating.
  function followAnimations(until) {
    const tick = () => { draw(); if (performance.now() < until) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  function draw() {
    const customizing = isCustomizing();
    layer.classList.toggle('is-customizing', customizing);
    const lr = layer.getBoundingClientRect();
    // Layer covers the whole document so lines in the grid padding still show.
    const docW = document.documentElement.scrollWidth; const docH = document.documentElement.scrollHeight;
    layer.style.width = docW + 'px';
    layer.style.height = docH + 'px';
    svg.setAttribute('width', docW);
    svg.setAttribute('height', docH);
    svg.setAttribute('viewBox', '0 0 ' + docW + ' ' + docH);
    const origin = { x: lr.left + scrollX, y: lr.top + scrollY };
    const rectOf = (card) => {
      const r = card.getBoundingClientRect();
      return { left: r.left + scrollX - origin.x, top: r.top + scrollY - origin.y, right: r.right + scrollX - origin.x, bottom: r.bottom + scrollY - origin.y };
    };
    const allRects = cards().filter((c) => !c.classList.contains('drag-placeholder')).map((c) => ({ id: c.dataset.module, ...rectOf(c) }));
    const frag = document.createDocumentFragment();
    const hitFrag = document.createDocumentFragment();
    let selectedMid = null;
    syncSolo();
    const chain = soloChain();
    const ownGroups = new Map(visibleSoloGroups().map((g) => [g.id, colorOf(g)]));
    for (const card of cards()) {
      const id = card.dataset.module;
      const faded = !!chain && !chain.ids.includes(id);
      card.classList.toggle('is-chain-faded', faded);
      // A card that is its own group gets a border in its group color.
      card.classList.toggle('is-solo-group', ownGroups.has(id));
      if (ownGroups.has(id)) card.style.setProperty('--solo-color', 'var(--line-' + ownGroups.get(id) + ')');
      else card.style.removeProperty('--solo-color');
    }
    const drawing = chain ? chain.connections : getConnections();
    for (const c of drawing) {
      const a = cardOf(c.a); const b = cardOf(c.b);
      if (!a || !b || a.classList.contains('drag-placeholder') || b.classList.contains('drag-placeholder')) continue;
      const ra = allRects.find((r) => r.id === c.a); const rb = allRects.find((r) => r.id === c.b);
      const route = routeAround(ra, rb, allRects);
      const k = key(c.a, c.b);
      const d = roundedPath(route.points);
      const color = colorOf(c);
      const lit = highlight && (highlight.key === k || highlight.color === color || !!highlight.keys?.has(k));
      const cls = 'conn' + (customizing && selected === k ? ' is-selected' : '') + (lit ? ' is-highlight' : '') + (highlight && !lit && !solo ? ' is-dim' : '');
      const colorStyle = 'stroke: var(--line-' + color + ')';
      const g = svgEl('g', { class: cls, 'data-a': c.a, 'data-b': c.b, 'data-kind': route.kind, 'data-color': color, 'data-points': JSON.stringify(route.points) });
      g.append(svgEl('path', { class: 'conn-line', d, style: colorStyle }));
      frag.append(g);
      // End dots live in the top layer so the cards (above the stroke layer) don't clip them in half.
      const eg = svgEl('g', { class: 'conn-ends' + (lit ? ' is-highlight' : '') + (highlight && !lit && !solo ? ' is-dim' : ''), 'data-color': color, 'aria-hidden': 'true' });
      for (const p of [route.points[0], route.points[route.points.length - 1]]) eg.append(svgEl('circle', { class: 'conn-end', cx: p.x, cy: p.y, r: 4, style: 'fill: var(--line-' + color + ')' }));
      hitFrag.append(eg);
      if (customizing) {
        const hg = svgEl('g', { class: cls, 'data-a': c.a, 'data-b': c.b });
        hg.append(svgEl('path', { class: 'conn-hit', d }));
        hitFrag.append(hg);
      }
      if (customizing && selected === k) selectedMid = route.mid;
    }
    if (drag) {
      const from = cardOf(drag.from);
      if (from) {
        const r = rectOf(from);
        const start = drag.side === 'top' ? { x: (r.left + r.right) / 2, y: r.top }
          : drag.side === 'bottom' ? { x: (r.left + r.right) / 2, y: r.bottom }
            : drag.side === 'left' ? { x: r.left, y: (r.top + r.bottom) / 2 }
              : { x: r.right, y: (r.top + r.bottom) / 2 };
        hitFrag.append(svgEl('path', { class: 'conn-preview', d: pointsToPath([start, { x: drag.x, y: drag.y }]) }));
      }
    }
    svg.replaceChildren(frag);
    hitSvg.replaceChildren(hitFrag);
    for (const el of [hitLayer]) {
      el.style.width = docW + 'px';
      el.style.height = docH + 'px';
    }
    hitSvg.setAttribute('width', docW);
    hitSvg.setAttribute('height', docH);
    hitSvg.setAttribute('viewBox', '0 0 ' + docW + ' ' + docH);
    hitLayer.classList.toggle('is-customizing', customizing);
    // Delete button for the selected line.
    let del = hitLayer.querySelector('.conn-delete');
    if (selectedMid) {
      if (!del) {
        del = h('button', { type: 'button', class: 'conn-delete', 'aria-label': 'Delete connection', title: 'Delete connection' }, icon('x'));
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          const [a, b] = selected.split('|');
          selected = null;
          setConnections(removeConnection(getConnections(), a, b));
        });
        hitLayer.append(del);
      }
      const [a, b] = selected.split('|');
      del.setAttribute('aria-label', 'Delete connection between ' + titleOf(a) + ' and ' + titleOf(b));
      del.style.left = selectedMid.x + 'px';
      del.style.top = selectedMid.y + 'px';
      // Compact color picker beside the x.
      const selConn = getConnections().find((c) => key(c.a, c.b) === selected);
      let pick = hitLayer.querySelector('.conn-colorpick');
      if (selConn) {
        if (!pick) {
          pick = h('div', { class: 'conn-colorpick', role: 'group', 'aria-label': 'Line color' });
          hitLayer.append(pick);
        }
        const cur = colorOf(selConn);
        pick.dataset.key = selected;
        pick.replaceChildren(...LINE_COLORS.map((lc) => h('button', {
          type: 'button', class: 'line-swatch' + (lc.id === cur ? ' is-active' : ''), dataset: { color: lc.id },
          style: '--swatch: var(--line-' + lc.id + ')', 'aria-label': 'Color ' + lc.label, 'aria-pressed': String(lc.id === cur), title: lc.label,
          onclick: (e) => { e.stopPropagation(); const conn = getConnections().find((c) => key(c.a, c.b) === selected); if (conn) paintLine(conn, lc.id); },
        })));
        pick.style.left = selectedMid.x + 'px';
        pick.style.top = (selectedMid.y + 18) + 'px';
      }
    } else if (del) del.remove();
    if (!selectedMid) hitLayer.querySelector('.conn-colorpick')?.remove();
  }

  // Connector dots and the Connect… picker on each card (Customize only).
  function decorate() {
    const customizing = isCustomizing();
    for (const card of cards()) {
      const id = card.dataset.module;
      const existing = card.querySelector(':scope > .conn-dots');
      if (!customizing) { if (existing) existing.remove(); card.querySelector(':scope > .conn-connect')?.remove(); continue; }
      if (existing) continue;
      const name = titleOf(id);
      const dots = h('div', { class: 'conn-dots', 'aria-hidden': 'true' },
        SIDES.map((s) => h('span', { class: 'conn-dot conn-dot-' + s, dataset: { side: s } })));
      card.append(dots);
      const connect = h('button', { type: 'button', class: 'btn small conn-connect', 'aria-haspopup': 'menu', 'aria-label': 'Connect ' + name + ' to another card', title: 'Connect to another card' }, icon('link'), h('span', {}, 'Connect…'));
      connect.addEventListener('click', (e) => {
        e.stopPropagation();
        const others = cards().filter((c) => c !== card);
        openPopoverMenu(connect, others.map((c) => {
          const other = c.dataset.module;
          const linked = hasConnection(getConnections(), id, other);
          return {
            label: (linked ? 'Disconnect from ' : 'Connect to ') + titleOf(other),
            onclick: () => setConnections(linked ? removeConnection(getConnections(), id, other) : addConnection(getConnections(), id, other)),
          };
        }));
      });
      card.append(connect);
    }
    schedule();
  }

  // --- drag from a dot ---
  const cardUnder = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const card = el && el.closest('.card[data-module]');
    return card && card.parentElement === grid ? card : null;
  };
  function clearTarget() {
    if (drag && drag.target) drag.target.classList.remove('conn-target');
    if (drag) drag.target = null;
  }
  function endDrag() {
    clearTarget();
    drag = null;
    document.body.classList.remove('is-connecting');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    schedule();
  }
  const toLayer = (e) => { const lr = layer.getBoundingClientRect(); return { x: e.clientX - lr.left, y: e.clientY - lr.top }; };
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    Object.assign(drag, toLayer(e));
    if (Math.hypot(e.clientX - drag.clientX0, e.clientY - drag.clientY0) > CLICK_SLOP) drag.moved = true;
    const over = cardUnder(e.clientX, e.clientY);
    const target = over && over.dataset.module !== drag.from ? over : null;
    if (target !== drag.target) { clearTarget(); if (target) { target.classList.add('conn-target'); drag.target = target; } }
    schedule();
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const over = cardUnder(e.clientX, e.clientY);
    const from = drag.from;
    const dot = drag.dot;
    // A click (no real movement, released on its own card or empty space) on a standalone card opens its group menu.
    const clicked = !drag.moved && (!over || over.dataset.module === from);
    endDrag();
    if (over && over.dataset.module !== from) setConnections(addConnection(getConnections(), from, over.dataset.module));
    else if (clicked && isStandalone(getConnections(), from)) openSoloMenu(dot, from);
  }
  const onCancel = (e) => { if (drag && e.pointerId === drag.pointerId) endDrag(); };

  grid.addEventListener('pointerdown', (e) => {
    const dot = e.target.closest('.conn-dot');
    if (!dot || !isCustomizing() || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const card = dot.closest('.card');
    e.preventDefault();
    e.stopPropagation();
    drag = { from: card.dataset.module, side: dot.dataset.side, dot, pointerId: e.pointerId, target: null, clientX0: e.clientX, clientY0: e.clientY, moved: false, ...toLayer(e) };
    document.body.classList.add('is-connecting');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    schedule();
  });

  // --- solo groups: click a standalone card's connector dot (Customize) ---
  function openSoloMenu(dot, id) {
    if (!dot || !dot.isConnected) return;
    const own = isSoloGroup(getSoloGroups(), id);
    openPopoverMenu(dot, [
      { label: 'Cancel' },
      own
        ? { label: 'Remove own group', onclick: () => setSoloGroups(removeSoloGroup(getSoloGroups(), id)) }
        : { label: 'Make its own group', onclick: () => setSoloGroups(addSoloGroup(getSoloGroups(), id, getConnections())) },
    ]);
  }

  // --- selecting / deleting a line (Customize only) ---
  hitSvg.addEventListener('click', (e) => {
    const g = e.target.closest('.conn');
    if (!g || !isCustomizing()) return;
    selected = key(g.dataset.a, g.dataset.b);
    draw();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!selected) return;
    if (e.target.closest('.conn, .conn-delete, .conn-colorpick, .line-legend, .line-legend-toggle')) return;
    selected = null;
    schedule();
  }, true);
  const typingTarget = (el) => !!(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (drag) { endDrag(); return; }
      if (e.defaultPrevented || typingTarget(e.target)) return;
      if (selected) { selected = null; schedule(); return; }
      if (solo) { e.preventDefault(); showAllLines(); }
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.defaultPrevented || typingTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const pop = document.querySelector('.popover, .popover-menu');
    if (pop && !pop.classList.contains('line-legend-popover')) return;
    if (!chains().length) return;
    e.preventDefault();
    cycleChain(e.key === 'ArrowRight' ? 1 : -1);
  });

  // --- keep lines in place as the layout changes ---
  const ro = new ResizeObserver(schedule);
  ro.observe(grid);
  new MutationObserver((records) => {
    for (const m of records) m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('card')) ro.observe(n); });
    schedule();
  }).observe(grid, { childList: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, { passive: true });
  grid.addEventListener('transitionend', schedule);
  grid.addEventListener('animationend', schedule);
  // Card moves animated with the Web Animations API (FLIP) don't resize anything: follow them.
  const follow = () => followAnimations(performance.now() + 400);
  grid.addEventListener('animationstart', follow);

  const visibleConnections = () => getConnections().filter((c) => {
    const a = cardOf(c.a); const b = cardOf(c.b);
    return a && b;
  });
  const visibleSoloGroups = () => getSoloGroups().filter((g) => g && cardOf(g.id) && isStandalone(getConnections(), g.id));
  // Chains in the user's custom cycling order (legend popover), new groups after in screen order.
  const chains = () => orderChains(connectionChains(visibleConnections(), cards().map((c) => c.dataset.module), visibleSoloGroups()), getChainOrder());
  const soloChain = () => (solo && chains().find((ch) => ch.ids.includes(solo))) || null;
  function syncSolo() {
    if (solo && !soloChain()) solo = null;
  }
  function announceLines(text) {
    let live = document.getElementById('line-solo-status');
    if (!live) {
      live = h('div', { id: 'line-solo-status', class: 'sr-only', role: 'status', 'aria-live': 'polite' });
      document.body.append(live);
    }
    live.textContent = text;
  }
  // Bring the cards for a shown line or chain into the window, above the open legend.
  function scrollCardsIntoView(ids) {
    const els = [];
    const seen = new Set();
    for (const id of ids) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const card = cardOf(id);
      if (card) els.push(card);
    }
    if (!els.length) return;
    const rects = els.map((el) => el.getBoundingClientRect());
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const margin = 12;
    const legend = legendEl.closest('.popover');
    const legendTop = legend ? legend.getBoundingClientRect().top : window.innerHeight;
    const viewTop = margin;
    const viewBottom = Math.max(viewTop + 80, Math.min(window.innerHeight, legendTop) - margin);
    const viewLeft = margin;
    const viewRight = window.innerWidth - margin;
    let dy = 0;
    let dx = 0;
    if (bottom - top > viewBottom - viewTop) dy = top - viewTop;
    else if (top < viewTop) dy = top - viewTop;
    else if (bottom > viewBottom) dy = bottom - viewBottom;
    if (right - left > viewRight - viewLeft) dx = left - viewLeft;
    else if (left < viewLeft) dx = left - viewLeft;
    else if (right > viewRight) dx = right - viewRight;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollBy({ left: dx, top: dy, behavior: reduce ? 'auto' : 'smooth' });
  }
  function showAllLines() {
    if (!solo) return;
    solo = null;
    announceLines('Showing all lines');
    draw();
    drawLegend();
  }
  // Left/Right: show one chain alone, stepping through the chains in the same order as the legend popover.
  function cycleChain(step) {
    const list = chains();
    if (!list.length) return;
    const cur = soloChain();
    const i = stepShownIndex(list.length, cur ? list.findIndex((ch) => ch.ids.includes(solo)) : -1, step);
    if (i < 0) return;
    const next = list[i];
    solo = next.ids[0];
    announceLines('Showing only ' + chainLabel(next));
    draw();
    drawLegend();
    scrollCardsIntoView(next.ids);
  }
  const setHighlight = (next) => { highlight = next; schedule(); };
  const pairLabel = (c) => titleOf(c.a) + ' \u2194 ' + titleOf(c.b);
  const chainLabel = (ch) => ch.ids.map(titleOf).join(ch.path ? ' \u2013 ' : ', ');
  const chainColors = (ch) => (ch.soloGroup ? [ch.color || DEFAULT_LINE_COLOR] : LINE_COLORS.filter((lc) => ch.connections.some((c) => colorOf(c) === lc.id)).map((lc) => lc.id));
  const colorLabelOf = (id) => (LINE_COLORS.find((lc) => lc.id === id) || {}).label || id;
  const swatch = (id) => h('span', { class: 'line-swatch-dot', style: '--swatch: var(--line-' + id + ')', 'aria-hidden': 'true' });
  function dismissColor(refocus) {
    if (!closeColor) return;
    const close = closeColor;
    closeColor = null;
    close(refocus);
  }
  // Recolor every line in the chain that uses fromId. A name follows the color only when no other line still uses it.
  function applyChainColor(ch, fromId, toId) {
    dismissColor(false);
    if (fromId === toId) return;
    if (ch.soloGroup) {
      const id = ch.ids[0];
      if (!colorUsedElsewhere(fromId, { solo: id })) setLegend(moveLegendName(getLegend(), fromId, toId));
      setSoloGroups(setSoloGroupColor(getSoloGroups(), id, toId));
      announceLines(titleOf(id) + ' is now ' + colorLabelOf(toId));
      return;
    }
    const targets = ch.connections.filter((c) => colorOf(c) === fromId);
    if (!targets.length) return;
    const targetKeys = new Set(targets.map((c) => key(c.a, c.b)));
    const others = colorUsedElsewhere(fromId, { keys: targetKeys });
    if (!others) setLegend(moveLegendName(getLegend(), fromId, toId));
    setConnections(recolorConnections(getConnections(), targets, toId));
    announceLines(colorLabelOf(fromId) + ' lines in ' + chainLabel(ch) + ' are now ' + colorLabelOf(toId));
    const dot = legendEl.querySelector('[data-focus="' + CSS.escape('lg-dot-' + ch.ids[0] + '-' + toId) + '"]');
    if (dot) dot.focus();
  }
  function openColorPopover(trigger, ch, fromId) {
    dismissColor(false);
    const label = chainLabel(ch);
    const palette = h('div', { class: 'line-color-choices', role: 'group', 'aria-label': 'Color for the ' + colorLabelOf(fromId) + ' lines in ' + label },
      LINE_COLORS.map((lc) => h('button', {
        type: 'button', class: 'line-swatch' + (lc.id === fromId ? ' is-active' : ''),
        style: '--swatch: var(--line-' + lc.id + ')',
        'aria-label': lc.label + ' for ' + label, 'aria-pressed': String(lc.id === fromId), title: lc.label,
        onclick: (e) => { e.stopPropagation(); applyChainColor(ch, fromId, lc.id); },
      })));
    closeColor = openPopover(trigger, palette, { label: 'Line color', className: 'line-color-popover', nested: true });
    palette.querySelector('[aria-pressed="true"]')?.focus();
  }

  function captureLegendFocus() {
    const active = document.activeElement;
    if (!active || !legendEl.contains(active) || !active.dataset.focus) return null;
    return { key: active.dataset.focus, start: active.selectionStart, end: active.selectionEnd };
  }
  function restoreLegendFocus(saved) {
    if (!saved) return;
    const el = legendEl.querySelector('[data-focus="' + CSS.escape(saved.key) + '"]');
    if (!el) return;
    el.focus();
    if (typeof saved.start === 'number' && el.setSelectionRange) el.setSelectionRange(saved.start, typeof saved.end === 'number' ? saved.end : saved.start);
  }

  // Recolor one line. If it was the last line of that color, the legend name follows it
  // unless the destination color already has a name.
  // Is a color still used by a connection or solo group other than the ones being recolored?
  function colorUsedElsewhere(color, { keys = new Set(), solo = null } = {}) {
    return getConnections().some((c) => colorOf(c) === color && !keys.has(key(c.a, c.b)))
      || getSoloGroups().some((g) => colorOf(g) === color && g.id !== solo);
  }
  function paintSolo(id, toId) {
    const g = getSoloGroups().find((x) => x.id === id);
    if (!g) return;
    const from = colorOf(g);
    if (from === toId) return;
    if (!colorUsedElsewhere(from, { solo: id })) setLegend(moveLegendName(getLegend(), from, toId));
    setSoloGroups(setSoloGroupColor(getSoloGroups(), id, toId));
  }

  function paintLine(c, toId) {
    const from = colorOf(c);
    if (from === toId) return;
    const k = key(c.a, c.b);
    const others = colorUsedElsewhere(from, { keys: new Set([k]) });
    if (!others) setLegend(moveLegendName(getLegend(), from, toId));
    setConnections(setConnectionColor(getConnections(), c.a, c.b, toId));
  }

  // --- reorder chains in the legend popover (drag the grip, or Up/Down on it) ---
  let chainDrag = null;
  const legendRows = () => [...legendEl.querySelectorAll('.line-legend-chain')];
  function commitChainOrder(key, finalIndex) {
    const list = chains();
    const from = list.findIndex((ch) => chainKey(ch) === key);
    if (from < 0) return;
    const next = moveChainInOrder(list, getChainOrder(), key, finalIndex);
    if (next.join('\u0000') === list.map(chainKey).join('\u0000')) return;
    setChainOrder(next);
    const pos = next.indexOf(key);
    announceLines(chainLabel(list[from]) + ' moved to position ' + (pos + 1) + ' of ' + next.length);
    drawLegend();
  }
  function clearDropMarks() {
    for (const r of legendRows()) r.classList.remove('drop-before', 'drop-after');
  }
  // Gap (0..n) the pointer is over: above a row's middle means before it, below means after it.
  function gapAt(y) {
    const rows = legendRows();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) return i;
    }
    return rows.length;
  }
  function markGap(gap) {
    clearDropMarks();
    const rows = legendRows();
    if (!rows.length) return;
    if (gap < rows.length) rows[gap].classList.add('drop-before');
    else rows[rows.length - 1].classList.add('drop-after');
  }
  legendEl.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.line-legend-grip');
    if (!grip || chainDrag || e.button !== 0) return;
    e.preventDefault();
    grip.focus({ preventScroll: true });
    chainDrag = { grip, key: grip.dataset.key, pointerId: e.pointerId, startY: e.clientY, started: false, gap: -1 };
    try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  legendEl.addEventListener('pointermove', (e) => {
    if (!chainDrag || e.pointerId !== chainDrag.pointerId) return;
    if (!chainDrag.started) {
      if (Math.abs(e.clientY - chainDrag.startY) < 4) return;
      chainDrag.started = true;
      chainDrag.grip.closest('.line-legend-chain').classList.add('is-dragging');
      legendEl.classList.add('is-reordering');
    }
    chainDrag.gap = gapAt(e.clientY);
    markGap(chainDrag.gap);
  });
  function endChainDrag(e, commit) {
    if (!chainDrag || (e && e.pointerId !== chainDrag.pointerId)) return;
    const d = chainDrag;
    chainDrag = null;
    clearDropMarks();
    legendEl.classList.remove('is-reordering');
    const row = d.grip.closest('.line-legend-chain');
    if (row) row.classList.remove('is-dragging');
    if (!commit || !d.started || d.gap < 0) return;
    const keys = legendRows().map((r) => r.dataset.key);
    const from = keys.indexOf(d.key);
    const finalIndex = d.gap > from ? d.gap - 1 : d.gap;
    commitChainOrder(d.key, finalIndex);
  }
  legendEl.addEventListener('pointerup', (e) => endChainDrag(e, true));
  legendEl.addEventListener('pointercancel', (e) => endChainDrag(e, false));
  legendEl.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.line-legend-grip');
    if (!grip) return;
    if (e.key === 'Escape' && chainDrag) { e.preventDefault(); e.stopPropagation(); endChainDrag(null, false); return; }
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!dir || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    const keys = legendRows().map((r) => r.dataset.key);
    const from = keys.indexOf(grip.dataset.key);
    const to = from + dir;
    if (from < 0 || to < 0 || to >= keys.length) {
      announceLines('Already ' + (dir < 0 ? 'first' : 'last') + ' in the cycling order');
      return;
    }
    commitChainOrder(grip.dataset.key, to);
  });

  function drawLegend() {
    syncSolo();
    dismissColor(false);
    const conns = visibleConnections();
    const allChains = chains();
    const current = soloChain();
    legendBtn.hidden = allChains.length === 0;
    legendBtn.classList.toggle('is-filtering', !!current);
    if (current) legendBtn.style.setProperty('--filter', 'var(--line-' + chainColors(current)[0] + ')');
    else legendBtn.style.removeProperty('--filter');
    const btnLabel = current ? 'Line legend, showing ' + chainLabel(current) : 'Line legend';
    legendBtn.title = btnLabel;
    legendBtn.setAttribute('aria-label', btnLabel);
    if (!allChains.length && closeLegend && legendBtn.getAttribute('aria-expanded') === 'true') { closeLegend(false); closeLegend = null; }
    const savedFocus = captureLegendFocus();
    const allBtn = h('button', {
      type: 'button', class: 'line-legend-all', 'aria-pressed': String(!current), 'aria-label': 'Show all lines', dataset: { focus: 'lg-all' },
      onclick: () => showAllLines(),
    }, 'All');
    const chainRows = allChains.map((ch) => {
      const label = chainLabel(ch);
      const on = !!current && ch.ids.includes(solo);
      const only = h('button', {
        type: 'button', class: 'line-legend-only', 'aria-pressed': String(on), dataset: { focus: 'lg-only-' + ch.ids[0] },
        'aria-label': on ? 'Show all lines' : 'Show only ' + label,
        title: on ? 'Show all lines' : 'Show only this chain',
        onclick: () => {
          solo = on ? null : ch.ids[0];
          announceLines(solo ? 'Showing only ' + label : 'Showing all lines');
          draw();
          drawLegend();
          if (solo) scrollCardsIntoView(ch.ids);
        },
      }, 'Only');
      const dots = chainColors(ch).map((id) => {
        const name = colorLabelOf(id);
        return h('button', {
          type: 'button', class: 'line-swatch-dot', style: '--swatch: var(--line-' + id + ')',
          'aria-label': 'Change ' + name + ' lines in ' + label, 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
          title: name + '. Click to change', dataset: { focus: 'lg-dot-' + ch.ids[0] + '-' + id },
          onclick: (e) => { e.stopPropagation(); openColorPopover(e.currentTarget, ch, id); },
        });
      });
      const reorderable = allChains.length > 1;
      const grip = reorderable ? h('button', {
        type: 'button', class: 'line-legend-grip', dataset: { focus: 'lg-grip-' + chainKey(ch), key: chainKey(ch) },
        'aria-label': 'Reorder ' + label + ': drag, or use the up and down arrow keys',
        title: 'Drag to reorder, or use Up/Down',
      }, icon('grip')) : null;
      const row = h('div', { class: 'line-legend-chain' + (on ? ' is-solo' : '') + (reorderable ? ' is-reorderable' : ''), dataset: { chain: ch.ids.join('|'), key: chainKey(ch) } },
        ...(grip ? [grip] : []),
        h('span', { class: 'line-legend-chain-colors' }, dots),
        h('span', { class: 'line-legend-pair' }, label),
        only);
      const keys = new Set(ch.connections.map((c) => key(c.a, c.b)));
      row.addEventListener('pointerenter', () => setHighlight({ keys }));
      row.addEventListener('pointerleave', () => setHighlight(null));
      return row;
    });
    legendEl.replaceChildren(
      h('div', { class: 'line-legend-bar' }, h('span', { class: 'line-legend-heading' }, 'Chains'), allBtn),
      h('div', { class: 'line-legend-chains' }, chainRows),
      h('p', { class: 'line-legend-keys' },
        h('kbd', {}, '←'), h('kbd', {}, '→'), h('span', {}, 'cycle groups'),
        h('span', { class: 'line-legend-keys-sep', 'aria-hidden': 'true' }, '·'),
        h('kbd', {}, 'Esc'), h('span', {}, 'show all')),
    );
    restoreLegendFocus(savedFocus);
    placeLegend();
  }
  function placeLegend() {
    const pop = legendEl.closest('.popover');
    if (!pop || !legendBtn.isConnected) return;
    const tr = legendBtn.getBoundingClientRect();
    const margin = 8;
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(margin, tr.left + tr.width / 2 - w / 2), window.innerWidth - w - margin);
    const below = tr.bottom + 6;
    const fitsBelow = below + pop.offsetHeight + margin <= window.innerHeight;
    pop.style.left = left + 'px';
    pop.style.top = (fitsBelow ? below : Math.max(margin, tr.top - 6 - pop.offsetHeight)) + 'px';
  }

  function drawBarButton() {
    bar.querySelector('.lines-toggle')?.remove();
    const n = getConnections().length + getSoloGroups().length;
    if (!isCustomizing() || !n) { panelOpen = false; return; }
    const btn = h('button', { type: 'button', class: 'btn small lines-toggle', 'aria-expanded': String(panelOpen), 'aria-controls': 'lines-panel' },
      icon('link'), h('span', {}, 'Lines (' + n + ')'));
    btn.addEventListener('click', () => { panelOpen = !panelOpen; drawPanel(); drawBarButton(); });
    const reset = bar.querySelector('#reset-layout');
    if (reset) bar.insertBefore(btn, reset); else bar.append(btn);
  }

  // Panel contents are rebuilt only when needed; typing in a legend name keeps focus.
  function drawPanel() {
    const show = isCustomizing() && panelOpen && getConnections().length + getSoloGroups().length > 0;
    panel.hidden = !show;
    panel.id = 'lines-panel';
    if (!show) return;
    const active = document.activeElement;
    const focusKey = active && panel.contains(active) ? active.dataset.focus : null;
    const selStart = focusKey && active.selectionStart;
    const rows = getConnections().map((c) => {
      const k = key(c.a, c.b);
      const cur = colorOf(c);
      const row = h('div', { class: 'lines-row', dataset: { key: k } },
        h('span', { class: 'lines-row-name' }, swatch(cur), h('span', {}, pairLabel(c))),
        h('div', { class: 'lines-swatches', role: 'group', 'aria-label': 'Color for ' + pairLabel(c) },
          LINE_COLORS.map((lc) => h('button', {
            type: 'button', class: 'line-swatch' + (lc.id === cur ? ' is-active' : ''), dataset: { color: lc.id, focus: 'sw-' + k + '-' + lc.id },
            style: '--swatch: var(--line-' + lc.id + ')', 'aria-label': lc.label + ' for ' + pairLabel(c), 'aria-pressed': String(lc.id === cur), title: lc.label,
            onclick: () => paintLine(c, lc.id),
          }))));
      row.addEventListener('pointerenter', () => setHighlight({ key: k }));
      row.addEventListener('pointerleave', () => setHighlight(null));
      row.addEventListener('focusin', () => setHighlight({ key: k }));
      row.addEventListener('focusout', () => setHighlight(null));
      return row;
    });
    // Cards that are their own group: one row each, with the same color swatches.
    for (const g of getSoloGroups()) {
      const cur = colorOf(g);
      const name = titleOf(g.id) + ' (own group)';
      rows.push(h('div', { class: 'lines-row lines-row-solo', dataset: { solo: g.id } },
        h('span', { class: 'lines-row-name' }, swatch(cur), h('span', {}, name)),
        h('div', { class: 'lines-swatches', role: 'group', 'aria-label': 'Color for ' + name },
          LINE_COLORS.map((lc) => h('button', {
            type: 'button', class: 'line-swatch' + (lc.id === cur ? ' is-active' : ''), dataset: { color: lc.id, focus: 'sw-solo-' + g.id + '-' + lc.id },
            style: '--swatch: var(--line-' + lc.id + ')', 'aria-label': lc.label + ' for ' + name, 'aria-pressed': String(lc.id === cur), title: lc.label,
            onclick: () => paintSolo(g.id, lc.id),
          })))));
    }
    const legend = normalizeLegendEntries();
    const legendRows = legend.map((e) => {
      const input = h('input', { type: 'text', class: 'lines-legend-input', value: e.name, maxlength: String(LEGEND_NAME_MAX), placeholder: 'Name this color',
        'aria-label': 'Legend name for ' + e.label, dataset: { focus: 'lg-' + e.id, color: e.id } });
      input.addEventListener('input', () => { setLegend(setLegendName(getLegend(), e.id, input.value)); drawLegend(); });
      return h('label', { class: 'lines-legend-row' }, swatch(e.id), h('span', { class: 'lines-legend-color' }, e.label), input);
    });
    panel.replaceChildren(
      h('div', { class: 'lines-panel-head' }, h('h2', {}, 'Lines'),
        h('button', { type: 'button', class: 'btn icon-btn small', 'aria-label': 'Close Lines panel', title: 'Close', dataset: { focus: 'close' }, onclick: () => { panelOpen = false; drawPanel(); drawBarButton(); bar.querySelector('.lines-toggle')?.focus(); } }, icon('x'))),
      h('div', { class: 'lines-list' }, rows),
      h('h3', { class: 'lines-legend-title' }, 'Legend'),
      h('p', { class: 'lines-legend-hint' }, 'Name the colors you use.'),
      h('div', { class: 'lines-legend-list' }, legendRows),
    );
    if (focusKey) {
      const el = panel.querySelector('[data-focus="' + CSS.escape(focusKey) + '"]');
      if (el) { el.focus(); if (selStart !== null && selStart !== undefined && el.setSelectionRange) el.setSelectionRange(selStart, selStart); }
    }
  }
  function normalizeLegendEntries() {
    const names = getLegend() || {};
    const used = new Set([...getConnections().map(colorOf), ...getSoloGroups().map(colorOf)]);
    return LINE_COLORS.filter((c) => used.has(c.id)).map((c) => ({ id: c.id, label: c.label, name: typeof names[c.id] === 'string' ? names[c.id] : '' }));
  }

  return {
    update() {
      if (!isCustomizing()) { selected = null; panelOpen = false; }
      highlight = null;
      drawLegend();
      drawPanel();
      drawBarButton();
      if (!isCustomizing()) selected = null;
      decorate();
      follow();
    },
    redraw: schedule,
    clearSelection() { selected = null; schedule(); },
  };
}
