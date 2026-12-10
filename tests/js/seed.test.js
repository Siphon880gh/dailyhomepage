import test from 'node:test';
import assert from 'node:assert/strict';
import { runSeeds } from '../../assets/js/seed.js';
import { visibleDecks } from '../../assets/js/lib/flashcardDecks.js';

function memoryDB(initial = {}) {
  const stores = new Map(Object.entries(initial).map(([name, rows]) => [name, new Map(rows.map((r) => [r.id, r]))]));
  const settings = new Map();
  return {
    async getAll(name) { return [...(stores.get(name)?.values() || [])]; },
    async put(name, row) {
      if (!stores.has(name)) stores.set(name, new Map());
      stores.get(name).set(row.id, structuredClone(row));
    },
    async delete(name, id) { stores.get(name)?.delete(id); },
    async getSetting(key, fallback) { return structuredClone(settings.has(key) ? settings.get(key) : fallback); },
    async setSetting(key, value) { settings.set(key, structuredClone(value)); },
  };
}

test('personal card updates apply once on fresh and previously seeded browsers', async () => {
  for (const existing of [false, true]) {
    const db = memoryDB(existing ? {
      decks: [{ id: 'logistics', name: 'Logistics' }],
      cards: [
        { id: 'custom', deckId: 'logistics', front: 'My own card', back: 'Keep me', reps: 7 },
        { id: 'pharmacy', deckId: 'logistics', front: "Mom's Pharmacy for Keytruda", back: 'Prevon Specialty', reps: 3, due: 1234 },
      ],
    } : {});
    if (existing) await db.setSetting('seeded', {
      links: true, sites: true, flashcards: true, habits: true, flashcardsPersonal: true,
    });
    await runSeeds(db);
    const before = await db.getAll('cards');
    await runSeeds(db);
    assert.deepEqual(await db.getAll('cards'), before);
    const calls = before.filter((c) => c.front.startsWith('Sarwari Office'));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].back, 'Between 2:30 PM and 3:30 PM on weekdays');
    const decks = await db.getAll('decks');
    assert.equal(decks.find((d) => d.id === calls[0].deckId).name, 'Logistics');
    const pharmacy = before.filter((c) => c.front === "Mom's Pharmacy for Keytruda (they call me)");
    assert.equal(pharmacy.length, 1);
    assert.equal(pharmacy[0].back, 'Preveon Specialty Pharmacy');
    if (existing) {
      assert.equal(pharmacy[0].id, 'pharmacy');
      assert.equal(pharmacy[0].reps, 3);
      assert.equal(pharmacy[0].due, 1234);
    }
    if (existing) assert.equal(before.find((c) => c.id === 'custom').reps, 7);
  }
});

test('Whole Foods moves once, preserving scheduling; Archived is first and hidden when empty', async () => {
  const original = { id: 'whole-foods', deckId: 'logistics', front: 'Pasadena Whole Foods Amazon Hub Lockers hours end',
    back: 'Custom hours', reps: 5, interval: 60, due: 123456, ease: 2.8, lapses: 2 };
  const db = memoryDB({ decks: [{ id: 'logistics', name: 'Logistics' }], cards: [original] });
  await db.setSetting('seeded', { links: true, sites: true, flashcards: true, habits: true, flashcardsPersonal: true });
  await runSeeds(db);
  const decks = await db.getAll('decks');
  const archived = decks.find((d) => d.name === 'Archived');
  const moved = (await db.getAll('cards')).find((c) => c.id === original.id);
  assert.deepEqual(moved, { ...original, deckId: archived.id });
  assert.equal(visibleDecks(decks, [moved])[0].id, archived.id);
  assert.ok(!visibleDecks(decks, []).some((d) => d.id === archived.id));
  // A later manual restoration must survive subsequent page loads.
  await db.put('cards', original);
  await runSeeds(db);
  assert.deepEqual((await db.getAll('cards')).find((c) => c.id === original.id), original);
});
