# Verification checklist

Use before converting any epic into milestones or implementation tasks.

## Epic structure

- [x] Each epic (E1–E9) describes a **major user or business capability**, not a single button or screen.
- [x] No epic is **only** a technical layer (e.g. “React setup”) without a clear user outcome.
- [x] Each epic can be split into **multiple milestones** later without rewriting the epic name.
- [x] **Later** epics (E10–E12) are not required for a credible MVP demo.

## Mandatory feature coverage

- [x] **Default modules on first load** → E1
- [x] **Weng always logged in** → E2
- [x] **Website reminders with red overdue state and time since visit** → E4
- [x] **Google search** → E3
- [x] **Internal + web links** → E3
- [x] **Notes and organization tools** → E5
- [x] **Flashcards + spaced repetition** → E6
- [x] **Weather, stocks (today/yesterday), news** → E7
- [x] **Learning tracking** → E8
- [x] **Habit tracking** → E9
- [x] **Customizable dashboard** → E1 (+ E2 settings)

## User needs & ICP

- [x] Primary daily loop in [user-flows.md](./user-flows.md) is supported by E1–E9 without gaps.
- [x] Differentiator (site cadence + SR + habits + brief on one board) maps to E4 + E6 + E9 + E7 under E1.

## Planning artifacts

- [x] [user-flows.md](./user-flows.md) covers onboarding, primary loop, secondary, and errors.
- [x] [persistence-and-ui-states.md](./persistence-and-ui-states.md) separates business data, settings, and UI state.
- [x] Every module called out in MVP has **empty / loading / error** expectations documented.

## Decisions & assumptions

- [x] Open decisions in [E0-planning-and-decisions.md](./E0-planning-and-decisions.md) are accepted or edited.
- [x] **E4 overdue rule** confirmed: red when last visit **older than** max allowed gap (or alternative documented).
- [x] Persistence strategy (local-first vs server-first) chosen before E2 milestones.

## Constraints

- [x] Plan stays **incremental** — no “build entire app” milestone hidden inside one epic.
- [x] External APIs identified at least at provider tier (even if keys come later).
- [x] Google search approach (embed vs redirect) chosen before E3 milestones.

## Gaps / missing outcomes

If any box fails, record the gap here before milestone work:

| Gap | Action (new epic / merge / defer) |
|-----|-----------------------------------|
| None — decisions 1–6 resolved in E0 | — |

---

## Sign-off

| Role | Name | Date | Epic map approved? |
|------|------|------|--------------------|
| Product owner | Weng | 2026-12-07 | ☑ Yes |

After approval, update [`.agents/state.json`](../../.agents/state.json) `status` from `awaiting_epic_confirmation` to `epics_confirmed` and set `current_epic_id` to the first implementation epic (recommended: **E2**).