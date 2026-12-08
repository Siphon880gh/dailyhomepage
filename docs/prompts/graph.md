# Graph prompt — Daily Homepage MVP

You are implementing the Daily Homepage MVP. This file is the **dependency graph** of milestones and the order to execute them. Run the [loop prompt](./loop.md) to actually do the work: it picks the next unblocked node from this graph using [`.agents/state.json`](../../.agents/state.json).

Read first: [`AGENTS.md`](../../AGENTS.md) (commit rules), [epic map § E–F](../product/epic-map.md) (decisions, milestones, acceptance criteria).

## Graph

```mermaid
graph TD
  E0M1[E0.M1 Plan + decisions] --> E2M1[E2.M1 Skeleton + verify harness]
  E2M1 --> E2M2[E2.M2 IndexedDB + settings + Weng]
  E2M2 --> E1M1[E1.M1 Module registry + states]
  E1M1 --> E1M2[E1.M2 Customizable layout]
  E1M1 --> E3M1[E3.M1 Google search]
  E1M1 --> E3M2[E3.M2 Links]
  E1M1 --> E4M1[E4.M1 Visit-rhythm logic]
  E4M1 --> E4M2[E4.M2 Site reminders module]
  E4M2 --> E4M3[E4.M3 Chrome history]
  E1M1 --> E5M1[E5.M1 Quick notes]
  E5M1 --> E5M2[E5.M2 Note organizing]
  E1M1 --> E6M1[E6.M1 SM-2]
  E6M1 --> E6M2[E6.M2 Decks + review]
  E1M1 --> E7M1[E7.M1 Proxy base + weather]
  E7M1 --> E7M2[E7.M2 Stocks]
  E7M1 --> E7M3[E7.M3 News]
  E1M1 --> E8M1[E8.M1 Learning]
  E1M1 --> E9M1[E9.M1 Habits]
  E1M2 & E3M1 & E3M2 & E4M3 & E5M2 & E6M2 & E7M2 & E7M3 & E8M1 & E9M1 --> REL1[REL.M1 README + screenshots]
  REL1 --> REL2[REL.M2 Push to main]
```

## Execution order (topological; parallel-safe nodes may run in any order)

| # | Node | Prompt |
|---|------|--------|
| 1 | E0.M1 | [epics/E0.md](./epics/E0.md#e0m1) |
| 2 | E2.M1 | [epics/E2.md](./epics/E2.md#e2m1) |
| 3 | E2.M2 | [epics/E2.md](./epics/E2.md#e2m2) |
| 4 | E1.M1 | [epics/E1.md](./epics/E1.md#e1m1) |
| 5 | E1.M2 | [epics/E1.md](./epics/E1.md#e1m2) |
| 6 | E3.M1 | [epics/E3.md](./epics/E3.md#e3m1) |
| 7 | E3.M2 | [epics/E3.md](./epics/E3.md#e3m2) |
| 8 | E4.M1 | [epics/E4.md](./epics/E4.md#e4m1) |
| 9 | E4.M2 | [epics/E4.md](./epics/E4.md#e4m2) |
| 10 | E4.M3 | [epics/E4.md](./epics/E4.md#e4m3) |
| 11 | E5.M1 | [epics/E5.md](./epics/E5.md#e5m1) |
| 12 | E5.M2 | [epics/E5.md](./epics/E5.md#e5m2) |
| 13 | E6.M1 | [epics/E6.md](./epics/E6.md#e6m1) |
| 14 | E6.M2 | [epics/E6.md](./epics/E6.md#e6m2) |
| 15 | E7.M1 | [epics/E7.md](./epics/E7.md#e7m1) |
| 16 | E7.M2 | [epics/E7.md](./epics/E7.md#e7m2) |
| 17 | E7.M3 | [epics/E7.md](./epics/E7.md#e7m3) |
| 18 | E8.M1 | [epics/E8.md](./epics/E8.md#e8m1) |
| 19 | E9.M1 | [epics/E9.md](./epics/E9.md#e9m1) |
| 20 | REL.M1 | [epics/REL.md](./epics/REL.md#relm1) |
| 21 | REL.M2 | [epics/REL.md](./epics/REL.md#relm2) |

Later epics (E10 auth, E11 sync/export, E12 polish) are **not** in this graph and must not be started.

## Rules for every node

- MVP mindset: implement exactly the acceptance criteria. No extras.
- No frameworks, Composer vendors, npm dependencies, or build step. PHP must run on PHP 7.4 (MAMP).
- A node is done only when `scripts/verify.sh` exits 0 with the node's new checks included.
- One or more small commits per node; never push until REL.M2.
