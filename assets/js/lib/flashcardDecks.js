import { uid } from './util.js';

export const isArchivedDeck = (deck) => deck.name.trim().toLowerCase() === 'archived';

export async function ensureArchivedDeck(db, decks) {
  let archived = decks.find(isArchivedDeck);
  if (!archived) {
    archived = { id: uid(), name: 'Archived', createdAt: Date.now() };
    await db.put('decks', archived);
    decks.push(archived);
  }
  return archived;
}

export function visibleDecks(decks, cards) {
  return decks.filter((d) => !isArchivedDeck(d) || cards.some((c) => c.deckId === d.id))
    .sort((a, b) => Number(isArchivedDeck(b)) - Number(isArchivedDeck(a)));
}
