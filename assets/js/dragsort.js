// Drag-and-drop reordering for dashboard cards (Customize mode).
// Pointer drag: a floating "shadow clone" follows the pointer while the real card
// becomes a dashed placeholder that moves through the grid; neighbours glide (FLIP).
// Keyboard: arrow keys on a card's drag handle move it one place. Escape cancels a drag.

const DUR = 260;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// FLIP: run a DOM/layout change, then animate every card from where it was to where it is.
// Also used for layout changes outside dragging (featured count, mosaic/even rows).
export function flipCards(grid, mutate) {
  const cards = [...grid.querySelectorAll(':scope > .card')];
  const before = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
  mutate();
  if (reduced()) return;
  for (const c of cards) {
    const a = before.get(c);
    const b = c.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: DUR, easing: EASE });
  }
}

// onReorder runs right after each reorder (inside the FLIP) so position-based styling,
// like featured cards, updates as the card travels rather than on drop.
export function enableDragSort(grid, { isActive, onCommit, labelOf, onReorder = null }) {
  const cardsOf = () => [...grid.querySelectorAll(':scope > .card')];
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  document.body.append(live);
  const announce = (msg) => { live.textContent = msg; };
  const position = (card) => `${labelOf(card.dataset.module)} moved to position ${cardsOf().indexOf(card) + 1} of ${cardsOf().length}.`;
  const flip = (mutate) => flipCards(grid, () => { mutate(); if (onReorder) onReorder(); });

  // Hit-test against layout boxes (offset*), which ignore the FLIP transforms, so cards don't jitter mid-glide.
  function cardAt(pageX, pageY, except) {
    for (const c of cardsOf()) {
      if (c === except) continue;
      const x = c.offsetLeft;
      const y = c.offsetTop;
      if (pageX >= x && pageX <= x + c.offsetWidth && pageY >= y && pageY <= y + c.offsetHeight) return c;
    }
    return null;
  }

  let drag = null;

  function begin(e) {
    const { card } = drag;
    const r = card.getBoundingClientRect();
    const ghost = card.cloneNode(true);
    ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    ghost.removeAttribute('aria-labelledby');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.classList.add('drag-ghost');
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    document.body.append(ghost);
    Object.assign(drag, { started: true, ghost, origin: r, grabX: e.clientX - r.left, grabY: e.clientY - r.top, order: cardsOf(), lastTarget: null });
    card.classList.add('drag-placeholder');
    document.body.classList.add('is-dragging');
    announce(`Picked up ${labelOf(card.dataset.module)}. Move to reorder, release to drop, Escape to cancel.`);
  }

  function track() {
    const { card, ghost, origin, grabX, grabY, x, y } = drag;
    ghost.style.transform = `translate(${x - grabX - origin.left}px, ${y - grabY - origin.top}px)`;
    const target = cardAt(x + window.scrollX, y + window.scrollY, card);
    if (!target) { drag.lastTarget = null; return; }
    if (target === drag.lastTarget) return; // wait until the pointer leaves the card we just moved past
    drag.lastTarget = target;
    const cards = cardsOf();
    const from = cards.indexOf(card);
    const to = cards.indexOf(target);
    flip(() => grid.insertBefore(card, from < to ? target.nextSibling : target));
  }

  // Scroll the page while dragging near the top or bottom edge.
  function autoscroll() {
    if (!drag || !drag.started) return;
    const edge = 72;
    const { y } = drag;
    const speed = y < edge ? -Math.ceil((edge - y) / 6) : y > innerHeight - edge ? Math.ceil((y - (innerHeight - edge)) / 6) : 0;
    if (speed) { window.scrollBy(0, speed); track(); }
    drag.raf = requestAnimationFrame(autoscroll);
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5) return;
      begin(e);
      drag.raf = requestAnimationFrame(autoscroll);
    }
    track();
  }

  function finish(commit) {
    const d = drag;
    drag = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    if (!d || !d.started) return;
    cancelAnimationFrame(d.raf);
    const { card, ghost, origin, order } = d;
    if (!commit) flip(() => order.forEach((c) => grid.append(c)));
    const cleanup = () => {
      ghost.remove();
      card.classList.remove('drag-placeholder');
      document.body.classList.remove('is-dragging');
    };
    if (reduced()) cleanup();
    else {
      // The clone settles into the card's new slot, then hands back to the real card.
      const to = card.getBoundingClientRect();
      ghost.classList.add('is-dropping');
      ghost.style.transform = `translate(${to.left - origin.left}px, ${to.top - origin.top}px)`;
      setTimeout(cleanup, 220);
    }
    const before = order.map((c) => c.dataset.module).join();
    const ids = cardsOf().map((c) => c.dataset.module);
    if (commit && ids.join() !== before) { onCommit(ids); announce(position(card)); } else if (!commit) announce('Reorder cancelled.');
  }
  const onUp = (e) => { if (drag && e.pointerId === drag.pointerId) finish(true); };
  const onCancel = () => finish(false);
  const onKey = (e) => { if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); finish(false); } };

  grid.addEventListener('pointerdown', (e) => {
    if (!isActive() || drag || e.button !== 0) return;
    const handle = e.target.closest('.drag-handle');
    const head = e.target.closest('.card-head');
    // Drag from the handle, or from the card header's empty space (not its buttons).
    if (!handle && (!head || e.target.closest('button, a, input, select, textarea'))) return;
    const card = e.target.closest('.card');
    if (!card || card.parentElement !== grid) return;
    e.preventDefault();
    drag = { card, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, started: false };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  });

  // Keyboard reordering from the drag handle.
  grid.addEventListener('keydown', (e) => {
    const handle = e.target.closest('.drag-handle');
    if (!handle || !isActive()) return;
    const dir = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const card = handle.closest('.card');
    const cards = cardsOf();
    const j = cards.indexOf(card) + dir;
    if (j < 0 || j >= cards.length) { announce(`${labelOf(card.dataset.module)} is already ${dir < 0 ? 'first' : 'last'}.`); return; }
    flip(() => grid.insertBefore(card, dir < 0 ? cards[j] : cards[j].nextSibling));
    handle.focus({ preventScroll: true });
    handle.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    onCommit(cardsOf().map((c) => c.dataset.module));
    announce(position(card));
  });
}
