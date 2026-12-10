// First-run defaults so every module has something to show. Each domain seeds once.
import { uid } from './lib/util.js';
import { newCard } from './lib/sm2.js';
import { ensureArchivedDeck } from './lib/flashcardDecks.js';

const SARWARI_CALL = {
  front: 'Sarwari Office calls you to confirm labs done window frame',
  back: 'Between 2:30 PM and 3:30 PM on weekdays',
};
const MOM_PHARMACY = {
  front: "Mom's Pharmacy for Keytruda (they call me)",
  back: 'Preveon Specialty Pharmacy',
};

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
    { title: 'Hacker News', url: 'https://news.ycombinator.com/', intervalDays: null },
    { title: 'WengTeachesCode on YouTube', url: 'https://www.youtube.com/@WengTeachesCode/', intervalDays: null },
    { title: 'LinkedIn', url: 'https://www.linkedin.com/', intervalDays: null },
  ];
  for (const s of items) await db.put('sites', { id: uid(), createdAt: now, lastClickAt: null, lastManualAt: null, ...s });
};

const PERSONAL_DECKS = [
  {
    name: 'Logistics',
    cards: [
      [MOM_PHARMACY.front, MOM_PHARMACY.back],
      [SARWARI_CALL.front, SARWARI_CALL.back],
      ['Reward apps at', 'Ralphs, Baskin Robbins'],
      ['Pasadena Whole Foods Amazon Hub Lockers hours end', 'Before 9pm on weekdays, before 7pm on Sat Sun'],
      ['Empty trash on', 'Dump into on Mon night >5pm. If lucky, Tues 7am\nDump into on Wed night >5pm. If lucky, Thurs 7am\nDump into on Fri night >5pm. If lucky, Sat 7am'],
      ['Avoid emptying trash on', 'Likely full on any time Sunday and the hours before emptying trash on Mon, Wed, Fri (before 5pm)'],
    ],
  },
  {
    name: 'PC Workflow',
    cards: [
      ['Mac Dock accidentally autohide', 'CMD+OPT+D. Toggle it back on.'],
      ['Cursor fold all levels in JS', 'CMD+SHIFT+P.. type “> fold level”'],
    ],
  },
  {
    name: 'RN Travel',
    cards: [
      ['Alhambra Password', 'W..5'],
      ['GMC Password', 'NewLogin66'],
      ['When signing in at nurseops', 'Always look at watch for date when signing in'],
      ['At end of shift', 'Next time make sure everything on right most column and bottom right corners of cells'],
    ],
  },
];

async function putDeckCards(db, { name, cards }, now) {
  const deckId = uid();
  await db.put('decks', { id: deckId, name, createdAt: now });
  for (const [front, back] of cards) {
    await db.put('cards', {
      id: uid(), deckId, front, back, reps: 0, interval: 0, ease: 2.5, due: now, lapses: 0, lastReviewedAt: null, createdAt: now,
    });
  }
}

async function seedPersonalDecks(db) {
  const now = Date.now();
  for (const deck of PERSONAL_DECKS) await putDeckCards(db, deck, now);
}

SEEDS.flashcards = seedPersonalDecks;

// Apply personal card updates once to existing browsers as well as fresh installs.
async function addSarwariCall(db) {
  const decks = await db.getAll('decks');
  let logistics = decks.find((d) => d.name === 'Logistics');
  if (!logistics) {
    logistics = { id: uid(), name: 'Logistics', createdAt: Date.now() };
    await db.put('decks', logistics);
  }
  const cards = await db.getAll('cards');
  if (!cards.some((c) => c.deckId === logistics.id && c.front === SARWARI_CALL.front)) {
    await db.put('cards', newCard({ id: uid(), deckId: logistics.id, ...SARWARI_CALL, createdAt: Date.now() }));
  }
}

async function archiveWholeFoodsCard(db) {
  const decks = await db.getAll('decks');
  const archived = await ensureArchivedDeck(db, decks);
  const logisticsIds = new Set(decks.filter((d) => d.name === 'Logistics').map((d) => d.id));
  for (const card of await db.getAll('cards')) {
    if (logisticsIds.has(card.deckId) && card.front === 'Pasadena Whole Foods Amazon Hub Lockers hours end') {
      await db.put('cards', { ...card, deckId: archived.id });
    }
  }
}

/** Replace legacy “Must know” starter deck on existing installs. */
async function migrateLegacyMustKnowDeck(db, done) {
  if (done.flashcardsPersonal) return;
  const decks = await db.getAll('decks');
  const mustKnow = decks.find((d) => d.name === 'Must know');
  const hasPersonal = PERSONAL_DECKS.every((d) => decks.some((x) => x.name === d.name));
  if (mustKnow) {
    const cards = await db.getAll('cards');
    for (const c of cards.filter((card) => card.deckId === mustKnow.id)) await db.delete('cards', c.id);
    await db.delete('decks', mustKnow.id);
  }
  if (!hasPersonal) await seedPersonalDecks(db);
  done.flashcardsPersonal = true;
}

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
  if (!done.flashcardsPersonal) {
    await migrateLegacyMustKnowDeck(db, done);
    changed = true;
  }
  if (!done.flashcardsSarwariCall) {
    await addSarwariCall(db);
    done.flashcardsSarwariCall = true;
    changed = true;
  }
  if (!done.flashcardsArchived) {
    await archiveWholeFoodsCard(db);
    done.flashcardsArchived = true;
    changed = true;
  }
  if (!done.flashcardsPreveonPharmacy) {
    for (const card of await db.getAll('cards')) {
      if (card.front === "Mom's Pharmacy for Keytruda" || card.front === MOM_PHARMACY.front) {
        await db.put('cards', { ...card, ...MOM_PHARMACY });
      }
    }
    done.flashcardsPreveonPharmacy = true;
    changed = true;
  }
  if (changed) await db.setSetting('seeded', done);
}
