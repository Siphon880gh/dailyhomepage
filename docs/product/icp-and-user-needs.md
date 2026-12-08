# ICP & user needs

Grounding for epic design. Concrete jobs and constraints, not feature lists.

## Functional needs

1. **Single starting screen** — Search, links, and daily brief without opening many tabs.
2. **Revisit discipline** — Important sites show **how long since last visit** and turn **red** when overdue against a preset interval.
3. **Low-friction capture** — Fleeting notes saved and findable quickly; light organization (tags/folders/tools).
4. **Durable recall** — “Must know” facts via a **daily flashcard queue** and spaced repetition.
5. **Ambient context** — Weather, watchlist stocks (today vs yesterday), and news headlines at a glance.
6. **Progress visibility** — Learning sessions and daily habits logged on the same surface as the dashboard.

## Usability needs

- Fast first paint; modules load and fail independently.
- Glanceable layout; **red** means action needed for sites (and optionally due cards).
- **No login ceremony** in MVP (Weng always signed in).
- Works as **browser homepage** — keyboard-friendly search, sensible focus order.

## Meaning / identity needs

- Feels like a **personal command center**, not a generic portal or cluttered widget board.
- **Calm accountability** — in-app nudges first; aggressive notifications deferred.

## Social / status needs (v1: minimal)

- No social features in MVP.
- Later: optional export/share of decks or streaks (E11 / polish).

---

## ICP 1 — Power-user individual (Weng)

| | |
|--|--|
| **Description** | Technically comfortable user consolidating personal productivity in one place |
| **Goals** | One morning routine; enforce site revisit habits; steady learning and habits |
| **Primary use cases** | Open homepage → search → clear red sites → flashcards → habits → scan news/stocks |
| **Alternatives today** | Notion home, Momentum + bookmarks, Anki, TickTick, plain Google homepage |
| **Differentiation** | **Unified** site cadence + SR + habits + brief on one customizable board |

## ICP 2 — Lifelong learner

| | |
|--|--|
| **Description** | Student or professional preparing for exams or skills |
| **Goals** | Retention, session tracking, course follow-through |
| **Primary use cases** | Decks per subject; log study time; dashboard shows due cards |
| **Alternatives** | Anki, Quizlet, Notion databases |
| **Differentiation** | Flashcards and learning log live on the **same** daily homepage |

## ICP 3 — Information-heavy knowledge worker

| | |
|--|--|
| **Description** | Reads news, tracks markets, revisits source sites and tools |
| **Goals** | Context + capture without app hopping |
| **Primary use cases** | Headlines and watchlist with bookmarked tools; notes from reading |
| **Alternatives** | Feedly, standalone watchlists, weather widget stack |
| **Differentiation** | **Visit cadence on links** plus brief widgets on one canvas |

---

## Epic derivation (traceability)

| Need cluster | Primary epics |
|--------------|---------------|
| Dashboard + modules | E1 |
| Weng + data survival | E2 |
| Search + links | E3 |
| Site revisit accountability | E4 |
| Notes + organize | E5 |
| Must-know SR | E6 |
| Weather / stocks / news | E7 |
| Learning log | E8 |
| Habits + streaks | E9 |