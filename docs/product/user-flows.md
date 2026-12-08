# User flows

Required planning artifact before milestone work.

## Onboarding / first-run

```mermaid
flowchart LR
  A[Open app] --> B[Session: Weng]
  B --> C[Default module grid]
  C --> D{First visit?}
  D -->|yes| E[Optional tour: red links = overdue sites]
  D -->|no| F[Daily loop]
  E --> G[Seed links / sites / habits / sample deck]
  G --> F
```

1. User lands as **Weng** (no login form).
2. Dashboard shows **all default modules** in preset layout.
3. First-run hint (dismissible): explain **red website rows** = overdue revisit.
4. Optional seed data for Weng: starter links, 1–2 habits, sample flashcard deck.

## Primary usage loop (daily)

```mermaid
flowchart TD
  O[Open homepage] --> S[Search optional]
  O --> W[Scan website reminders]
  W --> R[Open red / due sites]
  R --> U[Visit timestamps update]
  O --> F[Flashcards due count]
  F --> Rev[Review session]
  O --> H[Habit check-ins]
  O --> B[Glance weather / stocks / news]
  O --> N[Quick note or open notes tool]
```

| Step | User intent | System behavior |
|------|-------------|-----------------|
| 1 | Orient | Render layout from persisted settings |
| 2 | Act on web | Search submits per E0 Google decision |
| 3 | Fix stale sites | List sorted by urgency; red when past interval |
| 4 | Learn | Show due count; review updates SR scheduling |
| 5 | Habits | Toggle today’s habits; update streaks |
| 6 | Context | Fetch or show cached brief widgets |
| 7 | Capture | Quick-add note without leaving dashboard |

## Secondary flows

### Customize dashboard

- Reorder modules, show/hide, reset to defaults (E1 + E2).

### Manage website reminders

- Add URL, title, **maximum gap** (revisit at least every N hours/days).
- Manual “Mark visited” if opened outside app.
- Edit or remove site.

### Links

- CRUD for internal routes and external URLs (E3).
- Optional grouping or favorites.

### Notes

- Quick capture from dashboard module.
- Full list / edit / tag or folder (E5).
- Navigate to “organize” tool route from link module.

### Flashcards

- Create deck and cards.
- Study due queue only (MVP).
- Browse deck outside review (optional MVP depth).

### Brief widgets

- Set weather location.
- Edit stock watchlist symbols.
- Configure news source or topic (provider-dependent).

### Learning & habits

- Add learning log entry (duration, topic).
- Define habits; view streak / history calendar.

### Settings

- Timezone display, theme (later E12), module defaults.

## Error & edge-case flows

| Scenario | Expected UX |
|----------|-------------|
| External API down (weather/stocks/news) | Module error state + retry; show last cached data if available |
| No flashcards due | Empty success: “Nothing due” + optional browse decks |
| Site never visited | Show “Never”; neutral until interval exceeded from first mark or open |
| Invalid stock symbol | Row error; rest of watchlist still renders |
| Persistence failure | Banner + retry; avoid silent data loss |
| Clock skew | Prefer server or normalized UTC for SR scheduling (E2 policy) |
| All modules hidden | Guardrail: offer reset layout |

## Out of scope for flow docs (later epics)

- Login / logout / account switch (E10)
- Export / import wizard (E11)
- Push notification permission flows