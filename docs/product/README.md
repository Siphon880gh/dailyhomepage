# Daily Homepage — Product planning

Epic-based product plan for incremental implementation. Agent state: [`.agents/state.json`](../../.agents/state.json).

## Documents

| Doc | Purpose |
|-----|---------|
| [E0 — Planning & decisions](./E0-planning-and-decisions.md) | App summary, scope, open decisions, Epic 0 completion |
| [ICP & user needs](./icp-and-user-needs.md) | Functional, usability, and market grounding |
| [User flows](./user-flows.md) | Onboarding, daily loop, secondary and error flows |
| [Persistence & UI states](./persistence-and-ui-states.md) | Data layers, offline behavior, module UI states |
| [Epic map](./epic-map.md) | Epic table, details, coverage, implementation order |
| [Verification checklist](./verification-checklist.md) | Validate epic structure before milestones |

## Epics at a glance

| ID | Name | Priority |
|----|------|----------|
| E0 | Planning & Decisions | Mandatory |
| E1 | Dashboard Shell & Module Platform | MVP |
| E2 | Identity, Settings & Persistence | MVP |
| E3 | Search & Navigation Hub | MVP |
| E4 | Website Visit Rhythm & Reminders | MVP |
| E5 | Notes & Knowledge Organization | MVP |
| E6 | Must-Know Flashcards (Spaced Repetition) | MVP |
| E7 | Daily Brief: Weather, Markets & News | MVP |
| E8 | Learning Progress Tracking | MVP |
| E9 | Habit Tracking & Streaks | MVP |
| E10 | Multi-User Auth & Account Lifecycle | Later |
| E11 | Sync, Backup & Export | Later |
| E12 | Polish, Accessibility & Performance | Later |

## Status

- **Epic map:** confirmed by Weng (2026-12-07). Decisions 1–6 resolved in [E0](./E0-planning-and-decisions.md).
- **Milestones:** [epic-map.md § F](./epic-map.md#f-milestones).
- **Execution prompts:** [graph](../prompts/graph.md), [loop](../prompts/loop.md), per-epic prompts in [`docs/prompts/epics/`](../prompts/epics/).
- **MVP:** complete (2026-12-07). All milestones in [`.agents/state.json`](../../.agents/state.json) are `done`; `scripts/verify.sh` passes. Follow-ups for Weng: grant MAMP Full Disk Access for live Chrome history; optionally add a Finnhub key.
