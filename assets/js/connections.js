// Connection lines between module cards.
// An SVG overlay over the grid draws one line per saved pair, routed from the cards' real
// positions. In Customize, cards show edge dots (drag from one onto another card to connect),
// a "Connect…" picker for keyboard use, and clicking a line selects it for deletion.
import { h, icon, openPopoverMenu, openPopover } from './dom.js';
import { routeAround, roundedPath, pointsToPath, addConnection, removeConnection, hasConnection,
  LINE_COLORS, colorOf, setConnectionColor, legendColorsInUse, setLegendName, LEGEND_NAME_MAX } from './lib/connections.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIDES = ['top', 'right', 'bottom', 'left'];

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function createConnections({ grid, getConnections, setConnections, isCustomizing, titleOf, getLegend = () => ({}), setLegend = () => {} }) {
  // Visible strokes sit behind the cards (cards have opaque backgrounds), so a line can never
  // draw over card content. Hit areas, the preview and the delete button live in a top layer.
  const svg = svgEl('svg', { class: 'conn-svg', 'aria-hidden': 'true' });
  const layer = h('div', { class: 'conn-layer conn-layer-back' }, svg);
  const hitSvg = svgEl('svg', { class: 'conn-svg', 'aria-hidden': 'true' });
  const hitLayer = h('div', { class: 'conn-layer conn-layer-front' }, hitSvg);
  document.body.append(layer, hitLayer);

  let selected = null; // key 'a|b' of the selected line
  let highlight = null; // { key } or { color }: emphasize matching lines (hovering a Lines panel row or a legend chip)
  const bar = document.getElementById('customize-bar');
  // Legend: swatch + name chips above the grid, right-aligned. Shown whenever connections are drawn.
  const legendEl = h('div', { class: 'line-legend', role: 'list', 'aria-label': 'Line legend' });
  // Progressive disclosure: one small trigger in the top bar, left of the theme button and Customize.
  // Clicking it opens the legend chips in a popover, so the legend never takes a row of its own.
  const legendBtn = h('button', {
    type: 'button', class: 'btn line-legend-toggle', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
    'aria-label': 'Line legend', title: 'Line legend', hidden: true,
  }, icon('link'));
  const actions = document.querySelector('.topbar-actions');
  actions.insertBefore(legendBtn, actions.querySelector('.theme-switch'));
  let closeLegend = null;
  legendBtn.addEventListener('click', () => {
    if (legendBtn.getAttribute('aria-expanded') === 'true') return; // the open popover closes itself on this click
    closeLegend = openPopover(legendBtn, legendEl, { label: 'Line legend', className: 'line-legend-popover' });
  });
  // Lines panel (Customize): colors per connection and legend names. Sits right after the Customize bar.
  const panel = h('section', { class: 'lines-panel', 'aria-label': 'Lines', hidden: true });
  bar.parentNode.insertBefore(panel, bar.nextSibling);
  let panelOpen = false;
  let drag = null; // { from, pointerId, x0, y0, preview, target }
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
    for (const c of getConnections()) {
      const a = cardOf(c.a); const b = cardOf(c.b);
      if (!a || !b || a.classList.contains('drag-placeholder') || b.classList.contains('drag-placeholder')) continue;
      const ra = allRects.find((r) => r.id === c.a); const rb = allRects.find((r) => r.id === c.b);
      const route = routeAround(ra, rb, allRects);
      const k = key(c.a, c.b);
      const d = roundedPath(route.points);
      const color = colorOf(c);
      const lit = highlight && (highlight.key === k || highlight.color === color);
      const cls = 'conn' + (customizing && selected === k ? ' is-selected' : '') + (lit ? ' is-highlight' : '') + (highlight && !lit ? ' is-dim' : '');
      const colorStyle = 'stroke: var(--line-' + color + ')';
      const g = svgEl('g', { class: cls, 'data-a': c.a, 'data-b': c.b, 'data-kind': route.kind, 'data-color': color, 'data-points': JSON.stringify(route.points) });
      g.append(svgEl('path', { class: 'conn-line', d, style: colorStyle }));
      frag.append(g);
      // End dots live in the top layer so the cards (above the stroke layer) don't clip them in half.
      const eg = svgEl('g', { class: 'conn-ends' + (lit ? ' is-highlight' : '') + (highlight && !lit ? ' is-dim' : ''), 'data-color': color, 'aria-hidden': 'true' });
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
          onclick: (e) => { e.stopPropagation(); const [x, y] = selected.split('|'); setConnections(setConnectionColor(getConnections(), x, y, lc.id)); },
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
    const over = cardUnder(e.clientX, e.clientY);
    const target = over && over.dataset.module !== drag.from ? over : null;
    if (target !== drag.target) { clearTarget(); if (target) { target.classList.add('conn-target'); drag.target = target; } }
    schedule();
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const over = cardUnder(e.clientX, e.clientY);
    const from = drag.from;
    endDrag();
    if (over && over.dataset.module !== from) setConnections(addConnection(getConnections(), from, over.dataset.module));
  }
  const onCancel = (e) => { if (drag && e.pointerId === drag.pointerId) endDrag(); };

  grid.addEventListener('pointerdown', (e) => {
    const dot = e.target.closest('.conn-dot');
    if (!dot || !isCustomizing() || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const card = dot.closest('.card');
    e.preventDefault();
    e.stopPropagation();
    drag = { from: card.dataset.module, side: dot.dataset.side, pointerId: e.pointerId, target: null, ...toLayer(e) };
    document.body.classList.add('is-connecting');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    schedule();
  });

  // --- selecting / deleting a line (Customize only) ---
  hitSvg.addEventListener('click', (e) => {
    const g = e.target.closest('.conn');
    if (!g || !isCustomizing()) return;
    selected = key(g.dataset.a, g.dataset.b);
    draw();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!selected) return;
    if (e.target.closest('.conn, .conn-delete, .conn-colorpick')) return;
    selected = null;
    schedule();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (drag) { endDrag(); return; }
    if (selected) { selected = null; schedule(); }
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
  const setHighlight = (next) => { highlight = next; schedule(); };
  const pairLabel = (c) => titleOf(c.a) + ' \u2194 ' + titleOf(c.b);
  const swatch = (id) => h('span', { class: 'line-swatch-dot', style: '--swatch: var(--line-' + id + ')', 'aria-hidden': 'true' });

  function drawLegend() {
    const entries = legendColorsInUse(visibleConnections(), getLegend());
    legendBtn.hidden = entries.length === 0;
    if (!entries.length && closeLegend && legendBtn.getAttribute('aria-expanded') === 'true') { closeLegend(false); closeLegend = null; }
    legendEl.replaceChildren(...entries.map((e) => {
      const chip = h('span', { class: 'line-legend-chip' + (e.name ? '' : ' is-unnamed'), role: 'listitem', dataset: { color: e.id } },
        swatch(e.id), h('span', { class: 'line-legend-name' }, e.name || 'Line legend'));
      chip.addEventListener('pointerenter', () => setHighlight({ color: e.id }));
      chip.addEventListener('pointerleave', () => setHighlight(null));
      return chip;
    }));
  }

  function drawBarButton() {
    bar.querySelector('.lines-toggle')?.remove();
    const n = getConnections().length;
    if (!isCustomizing() || !n) { panelOpen = false; return; }
    const btn = h('button', { type: 'button', class: 'btn small lines-toggle', 'aria-expanded': String(panelOpen), 'aria-controls': 'lines-panel' },
      icon('link'), h('span', {}, 'Lines (' + n + ')'));
    btn.addEventListener('click', () => { panelOpen = !panelOpen; drawPanel(); drawBarButton(); });
    const reset = bar.querySelector('#reset-layout');
    if (reset) bar.insertBefore(btn, reset); else bar.append(btn);
  }

  // Panel contents are rebuilt only when needed; typing in a legend name keeps focus.
  function drawPanel() {
    const show = isCustomizing() && panelOpen && getConnections().length > 0;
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
            onclick: () => setConnections(setConnectionColor(getConnections(), c.a, c.b, lc.id)),
          }))));
      row.addEventListener('pointerenter', () => setHighlight({ key: k }));
      row.addEventListener('pointerleave', () => setHighlight(null));
      row.addEventListener('focusin', () => setHighlight({ key: k }));
      row.addEventListener('focusout', () => setHighlight(null));
      return row;
    });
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
      h('p', { class: 'lines-legend-hint' }, 'Name the colors you use. Named colors appear in the line legend, opened from the top bar.'),
      h('div', { class: 'lines-legend-list' }, legendRows),
    );
    if (focusKey) {
      const el = panel.querySelector('[data-focus="' + CSS.escape(focusKey) + '"]');
      if (el) { el.focus(); if (selStart !== null && selStart !== undefined && el.setSelectionRange) el.setSelectionRange(selStart, selStart); }
    }
  }
  function normalizeLegendEntries() {
    const names = getLegend() || {};
    const used = new Set(getConnections().map(colorOf));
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
