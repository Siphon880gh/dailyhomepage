// First-run defaults so every module has something to show. Each domain seeds once.
import { uid } from './lib/util.js';

const SEEDS = {
  links: async (db) => {
    const now = Date.now();
    const items = [
      { label: 'Weng apps (localhost)', href: '../', kind: 'internal', group: 'Internal apps' },
      { label: 'GitHub', href: 'https://github.com/Siphon880gh', kind: 'external', group: 'Web' },
      { label: 'Gmail', href: 'https://mail.google.com/', kind: 'external', group: 'Web' },
    ];
    for (const [i, l] of items.entries()) await db.put('links', { id: uid(), order: i, createdAt: now, ...l });
  },
};

SEEDS.sites = async (db) => {
  const now = Date.now();
  const items = [
    { title: 'Hacker News', url: 'https://news.ycombinator.com/', intervalDays: 1 },
    { title: 'WengTeachesCode on YouTube', url: 'https://www.youtube.com/@WengTeachesCode/', intervalDays: 7 },
    { title: 'LinkedIn', url: 'https://www.linkedin.com/', intervalDays: null },
  ];
  for (const s of items) await db.put('sites', { id: uid(), createdAt: now, lastClickAt: null, lastManualAt: null, ...s });
};

SEEDS.flashcards = async (db) => {
  const now = Date.now();
  const deckId = uid();
  await db.put('decks', { id: deckId, name: 'Must know', createdAt: now });
  const cards = [
    ['What does SM-2 stand for?', 'SuperMemo 2, the spaced repetition algorithm behind these reviews.'],
    ['Chrome history timestamps count from…', 'Microseconds since 1601-01-01 UTC.'],
    ['HTTP status for "Too Many Requests"?', '429'],
  ];
  for (const [front, back] of cards) {
    await db.put('cards', { id: uid(), deckId, front, back, reps: 0, interval: 0, ease: 2.5, due: now, lapses: 0, lastReviewedAt: null, createdAt: now });
  }
};

SEEDS.habits = async (db) => {
  const now = Date.now();
  for (const [i, name] of ['Exercise', 'Read 20 minutes', 'Review flashcards'].entries()) {
    await db.put('habits', { id: uid(), name, order: i, createdAt: now });
  }
};

export async function runSeeds(db) {
  const done = await db.getSetting('seeded', {});
  let changed = false;
  for (const [key, fn] of Object.entries(SEEDS)) {
    if (done[key]) continue;
    await fn(db);
    done[key] = true;
    changed = true;
  }
  if (changed) await db.setSetting('seeded', done);
}
