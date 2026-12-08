// Mosaic layout: cards keep their natural height and pack into columns.
// The grid uses tiny row tracks (see .grid.is-mosaic); each card spans as many
// tracks as its height plus the gap needs. Source order is kept (no dense packing),
// so the visual order still matches the drag order.
const UNIT = 4; // px; must match grid-auto-rows in .grid.is-mosaic

export function enableMasonry(grid) {
  const on = () => grid.classList.contains('is-mosaic');
  const gap = () => parseFloat(getComputedStyle(grid).columnGap) || 18;
  const cards = () => grid.querySelectorAll(':scope > .card');

  function size(card) {
    if (!on()) { card.style.gridRowEnd = ''; return; }
    const v = 'span ' + Math.ceil((card.offsetHeight + gap()) / UNIT);
    if (card.style.gridRowEnd !== v) card.style.gridRowEnd = v;
  }

  // Content loads, notes get added, panels open: re-measure whenever a card's size changes.
  const ro = new ResizeObserver((entries) => { for (const e of entries) size(e.target); });
  const mo = new MutationObserver((records) => {
    for (const m of records) {
      m.removedNodes.forEach((n) => { if (n.nodeType === 1) ro.unobserve(n); });
      m.addedNodes.forEach((n) => { if (n.nodeType === 1 && n.classList.contains('card')) ro.observe(n); });
    }
  });
  mo.observe(grid, { childList: true });
  cards().forEach((c) => ro.observe(c));

  // Synchronous re-measure, for use inside a FLIP so cards animate to their final spot.
  return { relayout: () => cards().forEach(size) };
}
