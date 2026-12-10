import { normalizeCategories, isFixedCategory } from './checkerCategories.js';
import { sortSites } from './visits.js';

export function moveInList(list, id, direction) {
  const next = [...list];
  const from = next.findIndex((item) => item.id === id);
  const to = from + direction;
  if (![-1, 1].includes(direction) || from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function moveCategory(categories, id, direction) {
  const cats = normalizeCategories(categories);
  return [...cats.filter(isFixedCategory), ...moveInList(cats.filter((c) => !isFixedCategory(c)), id, direction)];
}

// Unconfigured sections retain automatic due ordering. New arrivals follow the saved items.
export function orderCheckers(sites, savedIds, lastVisitById, now) {
  const sorted = sortSites(sites, lastVisitById, now);
  if (!Array.isArray(savedIds) || !savedIds.length) return sorted;
  const rank = new Map([...new Set(savedIds)].map((id, i) => [id, i]));
  return sorted.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}
