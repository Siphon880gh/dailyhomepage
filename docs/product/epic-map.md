# Epic map

Major capability groups for incremental delivery. Epics were confirmed by Weng on 2026-12-07; milestones with acceptance criteria and automated verification are in **section F** below, and the execution graph is in [`docs/prompts/graph.md`](../prompts/graph.md).

## A. Epic list

| Epic ID | Epic Name | Goal / outcome | Includes (features / stories) | Derived from | Priority |
|--------|-----------|----------------|--------------------------------|--------------|----------|
| E0 | Planning & Decisions | Aligned scope and boundaries | Flows, persistence plan, decisions, this map | Process | Mandatory |
| E1 | Dashboard Shell & Module Platform | Customizable home with pluggable modules | Module registry, default bundle, layout, in-app routes, per-slot chrome | MVP modules, usability | MVP |
| E2 | Identity, Settings & Persistence | Weng’s data survives sessions | Fixed Weng bootstrap, settings service, domain repositories, time policy | Mandatory Weng | MVP |
| E3 | Search & Navigation Hub | Search web and jump to tools fast | Google search UX, link tiles, favorites, favicons optional | Functional search/links | MVP |
| E4 | Website Visit Rhythm & Reminders | See and fix overdue revisits | Site list, max gap, last visit, relative time, red overdue, open updates visit | Core differentiator | MVP |
| E5 | Notes & Knowledge Organization | Capture and lightly structure notes | Quick add, list/edit, tags/folders, organize tool routes | Notes requirement | MVP |
| E6 | Must-Know Flashcards (SR) | Clear daily due queue with SR | Decks, cards, review flow, SM-2-like scheduling, due badge | Flashcards requirement | MVP |
| E7 | Daily Brief: Weather, Markets & News | Context in under 30 seconds | Weather, watchlist today/yesterday, headlines, stale/cache UI | Weather/stocks/news | MVP |
| E8 | Learning Progress Tracking | Visible learning momentum | Session log, history list, optional tie-in from SR time | Learning tracking | MVP |
| E9 | Habit Tracking & Streaks | Daily habit consistency | Habit CRUD, today checklist, streaks, simple history | Habit tracking | MVP |
| E10 | Multi-User Auth & Account Lifecycle | Real accounts and logout | Login, sessions, per-user isolation | Deferred auth | Later |
| E11 | Sync, Backup & Export | Portability and backup | JSON/Markdown export, optional cloud sync | Nice-to-have | Later |
| E12 | Polish, Accessibility & Performance | Production-quality UX | a11y, perf budgets, themes, keyboard map | Quality bar | Later |

---

## B. Epic details

### E0. Planning & Decisions

- **Goal / user outcome:** Team (and agent) shares one definition of MVP and module boundaries before coding milestones.
- **Why this epic exists:** Greenfield project; wrong persistence or module API forces expensive rework.
- **Includes:** Decision log, [user flows](./user-flows.md), [persistence plan](./persistence-and-ui-states.md), verification, `state.json`.
- **Dependencies:** None.
- **Risks / unknowns:** API vendor delay — mitigate with stubbed module data contracts in E1/E7.
- **Out of scope:** Milestone/task breakdown until epic map confirmed.
- **Suggested order:** First.

### E1. Dashboard Shell & Module Platform

- **Goal / user outcome:** User arranges a personal dashboard; each product area is a module with consistent loading/error behavior.
- **Why this epic exists:** “Customizable” + “modules by default” is the product chassis.
- **Includes:** `ModuleDefinition` contract; register built-in modules; default grid; persist order/visibility; deep links to module routes.
- **Dependencies:** E0; E2 for layout persistence.
- **Risks / unknowns:** Over-engineering drag-resize — MVP: order + show/hide.
- **Out of scope:** Third-party plugin store.
- **Suggested order:** After E2 minimum (or tightly parallel).

### E2. Identity, Settings & Persistence

- **Goal / user outcome:** Weng’s notes, sites, cards, and layout survive reloads.
- **Why this epic exists:** Mandatory always-Weng session; every epic needs storage boundaries.
- **Includes:** User bootstrap; settings API; per-domain stores; `updatedAt` / timezone rules for SR and habits.
- **Dependencies:** E0 persistence decision.
- **Risks / unknowns:** Late DB choice blocks all epics.
- **Out of scope:** OAuth, registration (E10).
- **Suggested order:** First implementation epic.

### E3. Search & Navigation Hub

- **Goal / user outcome:** Search the web and open internal tools from one hub module.
- **Why this epic exists:** Replacing homepage requires search + navigation at least as fast as Google alone.
- **Includes:** Search box behavior; link CRUD; internal vs external; optional search module placement in shell.
- **Dependencies:** E1, E2.
- **Risks / unknowns:** Google ToS for embeds.
- **Out of scope:** Private search index.
- **Suggested order:** Early wave (with E4, E7).

### E4. Website Visit Rhythm & Reminders

- **Goal / user outcome:** User immediately sees which tracked sites are overdue (red) and updates visits by opening them.
- **Why this epic exists:** Primary differentiator vs generic start pages and separate bookmark tools.
- **Includes:** CRUD tracked sites; `maxGap`; display elapsed since visit; red when overdue; mark visited on open/manual.
- **Dependencies:** E1 module slot; E2 persistence.
- **Risks / unknowns:** Passive tracking — MVP is on-open + manual only.
- **Out of scope:** Browser extension instrumentation.
- **Suggested order:** Early wave.

**Overdue rule (confirmed):** only sites with an interval can turn red. `overdue = interval && (now - (lastVisitedAt ?? createdAt)) > interval`. Sites without an interval never turn red. `lastVisitedAt` is the latest of Chrome history (read by PHP), link click, and the manual Visited button.

### E5. Notes & Knowledge Organization

- **Goal / user outcome:** Capture thoughts in seconds and find them via light structure.
- **Why this epic exists:** Notes and organize tools are explicit product pillars on the same app.
- **Includes:** Quick capture widget; note list/detail; tags or folders; routes for organize views.
- **Dependencies:** E1, E2, E3 internal links.
- **Risks / unknowns:** Notion parity creep — cap MVP at markdown/plain + tags.
- **Out of scope:** Real-time collaboration, AI summarize.
- **Suggested order:** Mid wave.

### E6. Must-Know Flashcards (Spaced Repetition)

- **Goal / user outcome:** User completes due reviews so critical facts stay retained.
- **Why this epic exists:** “Must know” + SR is a core daily outcome.
- **Includes:** Deck/card CRUD; review UI (show answer, grade); schedule updates; dashboard due count.
- **Dependencies:** E1, E2; events optional to E8.
- **Risks / unknowns:** Algorithm tuning — ship SM-2 baseline first.
- **Out of scope:** Public deck marketplace.
- **Suggested order:** Mid wave.

### E7. Daily Brief: Weather, Markets & News

- **Goal / user outcome:** Weather, portfolio glance, and headlines without leaving the board.
- **Why this epic exists:** Stated MVP surface area; completes “morning open” loop.
- **Includes:** Weather module; watchlist with today/yesterday change; headline list; cache + stale UI.
- **Dependencies:** E1, E2; API keys from E0.
- **Risks / unknowns:** Rate limits, market hours copy.
- **Out of scope:** Trading, tax-lot portfolio accounting.
- **Suggested order:** Early wave (parallel).

### E8. Learning Progress Tracking

- **Goal / user outcome:** User sees that learning time accumulates over days/weeks.
- **Why this epic exists:** Pairs with flashcards and notes for “learning” pillar.
- **Includes:** Manual session entries; list/filter by week; optional auto-duration from SR session end.
- **Dependencies:** E2; soft link E6.
- **Risks / unknowns:** Overlap with E9 — keep learning content-focused, habits routine-focused.
- **Out of scope:** LMS integrations.
- **Suggested order:** Late MVP wave.

### E9. Habit Tracking & Streaks

- **Goal / user outcome:** User checks off daily habits and sees streak continuity.
- **Why this epic exists:** Completes accountability loop on same dashboard.
- **Includes:** Habit definitions; per-day completion; streak calculation; minimal history view.
- **Dependencies:** E1, E2.
- **Risks / unknowns:** Notification requests deferred.
- **Out of scope:** Push reminders (later).
- **Suggested order:** Late MVP wave (parallel with E8).

### E10. Multi-User Auth & Account Lifecycle

- **Goal / user outcome:** Secure login/logout and isolated data per user.
- **Why:** Explicitly deferred from MVP.
- **Includes:** Auth provider integration, session cookies/tokens, migrate Weng-only data model.
- **Dependencies:** MVP stable.
- **Out of scope:** SSO enterprise (unless requested later).

### E11. Sync, Backup & Export

- **Goal / user outcome:** User owns data and can restore or move it.
- **Includes:** Export formats, import validation, optional sync service.
- **Dependencies:** E2 stable schemas.

### E12. Polish, Accessibility & Performance

- **Goal / user outcome:** Comfortable daily use for hours; keyboard and screen reader viable.
- **Includes:** WCAG-oriented pass, LCP targets, theme tokens, shortcut map.

---

## C. Coverage check

| Requirement | Epics |
|-------------|--------|
| Customizable dashboard, modules default on | E1 |
| Weng always logged in | E2 (logout E10) |
| Google search | E3 |
| Website reminders, red, time since visit | E4 |
| Internal + web links | E3 |
| Notes + organize tools | E5 |
| Flashcards + spaced repetition | E6 |
| Weather, stocks today/yesterday, news | E7 |
| Learning tracking | E8 |
| Habit tracking | E9 |
| Incremental agent implementation | E1 module API + E2 boundaries |
| ICP “one command center” | E1–E9 together |

---

## D. Recommended epic implementation order

```text
E0 confirm → E2 → E1 → (E3 ∥ E4 ∥ E7) → E5 → E6 → (E8 ∥ E9) → E10–E12
```

Parallel notes:

- **E3, E4, E7** share shell + persistence only; minimal cross-dependencies.
- **E8** can consume review-session events from **E6** when both exist.
- Do not start **E10** until MVP epics meet verification checklist.

---

## E. Confirmed tech decisions (2026-12-07)

| # | Decision | Choice |
|---|----------|--------|
| 1 | Persistence | Local-first in the browser, IndexedDB (`dailyhomepage` DB) |
| 2 | Google search | Search box that opens Google results in a new tab (no embed) |
| 3 | APIs | Free tiers: Open-Meteo (weather, no key), Finnhub `/quote` (stocks, free key), Google News RSS (news, no key). Keys live in gitignored `config.php`; `config.example.php` is committed |
| 4 | Visit tracking | `api/history.php` reads a temp copy of Chrome's local `History` SQLite; merged with link-click and manual Visited fallbacks; degrades with a notice when unreadable |
| 5 | Hosting | Single `index.php`, plain PHP endpoints under `api/`, plain ES-module JS + CSS, no build step, no Composer, no npm deps |
| 6 | Red rule | Only when an interval is defined; red when the last visit is older than the interval |

Runtime note: Weng's MAMP Apache runs **PHP 7.4**, so all PHP must stay 7.4-compatible (no `match`, `str_contains`, named args, union types). `scripts/verify.sh` lints with MAMP's PHP 7.4 CLI when present.

---

## F. Milestones

Every milestone is verified by `scripts/verify.sh` (exit 0). Each row names the extra checks the milestone adds to that script. Status lives in [`.agents/state.json`](../../.agents/state.json).

| ID | Milestone | Depends on | Acceptance criteria | Automated verification |
|----|-----------|-----------|---------------------|------------------------|
| E0.M1 | Decisions resolved, plan + prompts committed | — | Decisions 1–6 recorded; epic map, graph and loop prompts exist; state = `epics_confirmed` | `node -e` parses `.agents/state.json`; files exist |
| E2.M1 | App skeleton + verification harness | E0.M1 | `index.php` renders an HTML shell (UTF-8); `config.example.php` committed, `config.php` gitignored; `scripts/verify.sh` runs lint, unit tests, HTTP checks, headless smoke | `verify.sh`: `php -l` (7.4) on all PHP; `node --test tests/js`; `php tests/php/run.php`; curl `index.php` = 200; smoke loads page with 0 console errors |
| E2.M2 | IndexedDB data layer, settings, Weng session | E2.M1 | `db.js` opens DB with all stores; generic CRUD; `settings` key/value; header greets “Weng” (always logged in, no logout) | unit: `lib/util.js` id/date helpers; smoke: `window.dh.ready === true`, `#user-name` text is `Weng`, a settings write survives reload |
| E1.M1 | Module registry, default layout, per-module states | E2.M2 | All 10 modules registered and visible on first load; each card has loading → ready/empty/error states with Retry | unit: `lib/layout.js` default + normalize; smoke: 10 `[data-module]` cards, none in error state for local modules |
| E1.M2 | Customizable layout | E1.M1 | Customize mode: move up/down, hide/show, wide/normal, reset; persisted in settings | unit: move/toggle/reset ops; smoke: hide a module via UI API, reload, still hidden; reset restores |
| E3.M1 | Google search box | E1.M1 | Enter query → opens `https://www.google.com/search?q=…` in new tab; empty query ignored | unit: `buildGoogleUrl`; smoke: form present |
| E3.M2 | Links (internal + external) | E1.M1 | Add/edit/delete links with kind internal/external and optional group; internal open same tab, external new tab; empty state | unit: `normalizeLink`, `isInternal`; smoke: seeded links render |
| E4.M1 | Visit-rhythm logic | E1.M1 | Relative “time since” text, overdue rule (decision 6), merge of visit sources | unit: `lib/visits.js` covers no-interval never red, overdue boundary, never-visited uses createdAt, merge picks latest |
| E4.M2 | Site reminders module | E4.M1 | Add/edit/delete tracked sites (URL, title, optional interval); click records visit; Visited button; red when overdue; sorted overdue first | smoke: add site with old visit + 1-day interval → card has `.overdue` |
| E4.M3 | Chrome history integration | E4.M2 | `api/history.php` copies Chrome History to temp, returns last visit per URL; frontend merges; notice when unavailable | php unit: Chrome time conversion, URL matching; curl `api/history.php` 200 + JSON with `available` key; POST with targets returns `results` |
| E5.M1 | Quick notes | E1.M1 | Quick-add note, list, edit, delete; empty state | smoke: create note via UI API, reload, persists |
| E5.M2 | Note organizing tools | E5.M1 | Tags, folder, pin, search filter, folder/tag filters, sort (pinned first, newest) | unit: `lib/notes.js` filter/sort/tags parse |
| E6.M1 | SM-2 scheduling | E1.M1 | SM-2 with grades Again/Hard/Good/Easy; due-queue selection | unit: `lib/sm2.js` intervals 1→6→EF×, lapse resets, EF floor 1.3, due filter |
| E6.M2 | Decks, cards, review | E6.M1 | Deck + card CRUD; review due queue (show answer, grade); due badge; “Nothing due” empty state | smoke: seeded deck shows due count; grade via UI API reduces due count |
| E7.M1 | API proxy base + weather | E1.M1 | `api/lib.php` (config, JSON, cached HTTP GET); `api/weather.php` (Open-Meteo geocode + forecast); weather module with city setting, error/retry, cached-at text | php unit: config loader defaults; curl `api/weather.php?city=…` 200 + JSON `ok` key |
| E7.M2 | Stocks today/yesterday | E7.M1 | `api/stocks.php` uses Finnhub quote (current vs previous close); missing key → `missing_key` → “Add key” empty state; per-symbol errors don’t break list | curl `api/stocks.php?symbols=AAPL` 200 + JSON (`ok` or `error: missing_key`) |
| E7.M3 | News headlines | E7.M1 | `api/news.php` parses Google News RSS (optional topic); 10 headlines | php unit: RSS parse of fixture; curl `api/news.php` 200 + JSON |
| E8.M1 | Learning tracking | E1.M1 | Log session (topic, minutes, date, note); list recent; this-week total + per-topic totals | unit: `lib/learning.js` week totals |
| E9.M1 | Habit tracking | E1.M1 | Habit CRUD; today check toggle; streak; last-7-days dots | unit: `lib/habits.js` streak (today/yesterday continuity, gaps) |
| REL.M1 | README + screenshots | all above | README with author block, description, features, setup (API keys, Chrome history), usage, screenshots in `docs/screenshots/` | files exist; screenshot PNGs non-empty; verify passes |
| REL.M2 | Push to `main` | REL.M1 | `git push origin main` (no PR), per Weng's explicit instruction | push exit code 0 |
