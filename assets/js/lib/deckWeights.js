// Deck weight utilities for weighted review and slider adjustment.

// Equal-distribution initial weights for a list of deck IDs (sums to 100).
export function initWeights(deckIds) {
  if (!deckIds.length) return {};
  const base = Math.floor(100 / deckIds.length);
  const rem = 100 - base * deckIds.length;
  return Object.fromEntries(deckIds.map((id, i) => [id, base + (i === 0 ? rem : 0)]));
}

// When deck `changedId` is set to `newValue` (0–100), proportionally rescale
// all other currently active (non-zero) weights so the total stays at 100.
export function adjustWeights(weights, changedId, newValue) {
  newValue = Math.max(0, Math.min(100, Math.round(newValue)));
  const others = Object.entries(weights).filter(([id, w]) => id !== changedId && w > 0);
  const otherTotal = others.reduce((s, [, w]) => s + w, 0);
  const remaining = 100 - newValue;
  const result = { ...weights, [changedId]: newValue };
  if (!others.length || otherTotal === 0) return result;
  const scale = remaining / otherTotal;
  let accum = 0;
  for (let i = 0; i < others.length; i++) {
    const [id, w] = others[i];
    if (i === others.length - 1) {
      result[id] = Math.max(0, remaining - accum);
    } else {
      result[id] = Math.max(0, Math.round(w * scale));
      accum += result[id];
    }
  }
  return result;
}

// Toggle a deck: if active (> 0) → disable and redistribute; if disabled → enable with equal share.
export function toggleWeight(weights, deckId, allDeckIds) {
  if ((weights[deckId] ?? 0) > 0) {
    return adjustWeights(weights, deckId, 0);
  }
  const activeCount = allDeckIds.filter(id => id !== deckId && (weights[id] ?? 0) > 0).length;
  const share = activeCount > 0 ? Math.floor(100 / (activeCount + 1)) : 100;
  return adjustWeights(weights, deckId, share);
}

// Build an interleaved review queue from dueCards using weighted round-robin.
// Decks with higher weight appear proportionally more often.
// Falls back to chronological order if no active-weight decks have due cards.
export function buildWeightedQueue(dueCards, decks, weights) {
  if (!dueCards.length) return [];
  const byDeck = new Map();
  for (const c of dueCards) {
    if (!byDeck.has(c.deckId)) byDeck.set(c.deckId, []);
    byDeck.get(c.deckId).push(c);
  }
  for (const cards of byDeck.values()) cards.sort((a, b) => (a.due ?? 0) - (b.due ?? 0));

  const active = decks
    .filter(d => (weights[d.id] ?? 0) > 0 && byDeck.has(d.id))
    .map(d => ({ id: d.id, weight: weights[d.id], credit: 0 }));

  if (!active.length) return dueCards.slice().sort((a, b) => (a.due ?? 0) - (b.due ?? 0));

  const totalWeight = active.reduce((s, d) => s + d.weight, 0);
  const result = [];
  while (active.some(d => byDeck.get(d.id)?.length > 0)) {
    for (const d of active) d.credit += d.weight / totalWeight;
    const eligible = active.filter(d => byDeck.get(d.id)?.length > 0);
    if (!eligible.length) break;
    eligible.sort((a, b) => b.credit - a.credit);
    const best = eligible[0];
    best.credit -= 1;
    result.push(byDeck.get(best.id).shift());
  }
  return result;
}
