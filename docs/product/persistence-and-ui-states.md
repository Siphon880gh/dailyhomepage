# Persistence & UI states

## State & persistence plan

### Persisted business data

| Domain | Entities | Notes |
|--------|----------|--------|
| Website rhythm | Site, `lastVisitedAt`, `maxGap` (interval), title, url | Red derived: now − lastVisit > maxGap |
| Links | Link, type (internal \| external), label, href, order | May overlap E4 URLs later |
| Notes | Note, title, body, tags/folders, `createdAt`, `updatedAt` | Markdown or plain text MVP |
| Flashcards | Deck, Card, SR fields (interval, ease, due, reps) | Per Weng user scope |
| Habits | Habit, completion records by date | Streaks computed |
| Learning | LearningEntry, duration, topic, optional link to deck/session | |
| Brief (cache) | CachedWeather, CachedQuote, CachedHeadlines, `fetchedAt` | TTL per provider |

### Persisted settings / preferences

- Dashboard layout: module order, visibility, column/span if applicable
- Weather location (lat/lon or city id)
- Stock watchlist symbol list
- News preferences (feed ids / topics — provider-specific)
- Dismissed first-run flags
- Timezone display preference

### Temporary UI state (not persisted)

- Drag-and-drop in progress
- Expanded/collapsed module chrome
- Scroll positions (optional remember per module later)
- Transient form drafts (optional local autosave later)

### Offline vs online behavior (MVP target)

| Capability | Offline | Online |
|------------|---------|--------|
| Layout, notes, habits, cards, sites | Read/write local store | IndexedDB only (decision 1); sync deferred to E11 |
| Weather / stocks / news | Show stale cache + timestamp | Refresh on interval |
| Google search | Depends on embed vs redirect | Full behavior |

**E0 decision required:** local-first with background refresh vs API-only writes.

---

## UI states (explicit)

Every module must implement at minimum:

| State | Purpose |
|-------|---------|
| **First-run** | Short copy or CTA when module has no user data yet |
| **Empty** | Valid zero-data (e.g. no habits defined — prompt to add) |
| **Loading** | Initial fetch or hydration |
| **Success** | Normal populated UI |
| **Error** | Failed fetch or save; retry action |
| **Confirmation** | After destructive or important actions (delete site, reset layout) |

### Module-specific edge presentations

| Module | Edge UI |
|--------|---------|
| E4 Websites | Red row/badge when overdue; “Never visited”; relative time (m/h/d) |
| E6 Flashcards | Due count badge on shell; empty queue vs “add cards” |
| E7 Stocks | Market closed label; missing symbol per row |
| E7 News | Empty feed; stale cache indicator |
| E9 Habits | All done today; broken streak explanation |

---

## Identity scope (MVP)

- Single logical user: **Weng**
- All repositories scoped to `userId = weng` (or constant) until E10
- No auth token; server may trust single-user mode only in dev/self-hosted

---

## Migration & versioning

- Schema version on app or store
- Epic E2 owns migrations; modules register domain migrations through shared boundary