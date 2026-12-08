# E0 — Planning & decisions

## App summary

| Field | Value |
|-------|--------|
| **App name** | Daily Homepage |
| **One-liner** | A customizable personal start page that nudges revisits, captures notes, drills must-know facts, and surfaces weather, markets, and news in one glance. |
| **Target platform** | Web — browser new-tab / homepage; responsive for tablet *(assumption)* |
| **Target users** | Self-directed learners and power users who want one daily command center (primary: Weng) |
| **Core success signal** | User opens the app daily: overdue sites are visible, flashcard queue progresses, habits are logged, and brief widgets are read without leaving the dashboard |

## Product scope

### MVP (must-have)

- All modules **on by default**
- User **Weng** always logged in (no logout in MVP)
- Customizable dashboard layout
- Google search
- Website reminders: time since last visit; **red** when revisit is overdue vs per-site interval
- Internal app links and external web links
- On-the-fly notes and tools to organize notes
- Flashcards with spaced repetition (“must know”)
- Weather; stocks (today / yesterday); news headlines
- Learning tracking and habit tracking (basic)

### Mandatory (from product brief)

- Default modules present on first load
- Fixed Weng session
- Recurring website reminders with visual overdue (red) state

### Later (nice-to-have)

- Logout and multi-user authentication
- Cloud sync and collaboration
- Native mobile app
- Advanced analytics and AI note features
- Push notifications for habits/sites

### Constraints

- Greenfield repository — build incrementally; no single-pass full codebase
- Stable **module interfaces** so epics ship independently
- External APIs: Open-Meteo, Finnhub (free key), Google News RSS
- Google search: redirect to Google results
- Server runtime is MAMP Apache with PHP 7.4 — keep PHP 7.4-compatible
- Auth beyond fixed Weng deferred to E10

### Must also include

- Per-module empty, loading, and error states
- Persisted user data across browser sessions

## Decisions (resolved by Weng, 2026-12-07)

| # | Decision | Resolution |
|---|----------|------------|
| 1 | Persistence | **Resolved:** local-first in the browser with IndexedDB |
| 2 | Google search | **Resolved:** search box that opens Google results (no embed) |
| 3 | Market & news APIs | **Resolved:** free tiers — Open-Meteo (weather, no key), Finnhub free key (stocks), Google News RSS (news, no key). Keys in gitignored `config.php`; `config.example.php` committed. Missing key → module shows an “add key” empty state |
| 4 | Website visit tracking | **Resolved:** PHP reads a temp copy of Chrome's local History SQLite (`~/Library/Application Support/Google/Chrome/Default/History`, Chrome time = µs since 1601-01-01) for last visit per tracked URL, merged with link-click recording and a manual **Visited** button. If History can't be read, fall back silently to click/Visited and show a small notice |
| 5 | Hosting topology | **Resolved:** single `index.php`, no routing framework, no Composer vendors; plain PHP endpoints in `api/`; plain JS/CSS, no build step |
| 6 | E4 red rule | **Resolved:** only when the link has an interval; red when the last visit is older than that interval. No interval → never red. Never visited → measured from when the site was added |

## Assumptions (confirmed)

- Web app served locally by MAMP at `http://localhost:8888/weng/app/dailyhomepage/` (PWA install deferred)
- Local-first persistence; sync/export later (E11)
- SM-2 for flashcards (grades Again / Hard / Good / Easy)
- Stock watchlist symbols configurable by Weng
- Website reminders: user adds URLs + optional per-site revisit interval
- MVP mindset: build what is scoped, no extras

## Epic 0 deliverables

- [x] User needs and ICP grounding → [icp-and-user-needs.md](./icp-and-user-needs.md)
- [x] User flows → [user-flows.md](./user-flows.md)
- [x] Persistence and UI states → [persistence-and-ui-states.md](./persistence-and-ui-states.md)
- [x] Epic map → [epic-map.md](./epic-map.md)
- [x] Verification checklist → [verification-checklist.md](./verification-checklist.md)
- [x] Agent state → [`.agents/state.json`](../../.agents/state.json)

## E0 outcome

Epic map confirmed and decisions resolved. Milestones with acceptance criteria and automated verification: [epic-map.md § F](./epic-map.md#f-milestones). Execution: [graph prompt](../prompts/graph.md) + [loop prompt](../prompts/loop.md).
