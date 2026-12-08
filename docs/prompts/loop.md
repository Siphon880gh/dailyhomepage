# Loop prompt — Daily Homepage MVP

Repeat this loop until every node in [graph.md](./graph.md) is `done` or `blocked`.

Working dir: `/Users/wengffung/dev/web/weng/app/dailyhomepage/` (Weng's Mac, local only — never cloud agents). App URL: `http://localhost:8888/weng/app/dailyhomepage/`.

## Loop

1. **Pick.** Read [`.agents/state.json`](../../.agents/state.json). Choose the first milestone in graph order whose status is `todo` (or `in_progress`) and whose `depends_on` are all `done`. If none remain, go to **Finish**.
2. **Mark.** Set its status to `in_progress`, set `current_milestone`.
3. **Read** its prompt in [`epics/`](./epics/) and its row in [epic-map § F](../product/epic-map.md#f-milestones).
4. **Implement** the acceptance criteria. Add the milestone's automated checks to the test suite (`tests/js/*.test.js`, `tests/php/*.php`, `tests/smoke/smoke.mjs`, or HTTP checks in `scripts/verify.sh`) **in the same step**.
5. **Verify.** Run `bash scripts/verify.sh`.
   - **Pass (exit 0):** commit in small focused commits (one per logical step) with clear messages. Follow [`AGENTS.md`](../../AGENTS.md): no `Co-authored-by` or AI co-author lines. Then set status `done`, record the commit hash(es) in `commits`, update `last_updated_iso`, and commit the state update (may be folded into the milestone's last commit).
   - **Fail:** increment `attempts`, record the failure summary in `last_error`, fix, and re-run step 5.
6. **Stop conditions for a milestone** (record, then continue with other unblocked nodes):
   - `attempts` reaches **4** failed verifications → status `blocked`, `blocker: "failed 4 attempts: <summary>"`.
   - Verification genuinely needs a human (e.g. an API key only Weng can create, macOS permission prompt) → status `needs_human`, `blocker: "<what Weng must do>"`. A missing optional API key is **not** a blocker if the module shows its "add key" empty state.
7. **Go to 1.** Never push mid-loop.

## Finish

1. Re-read `state.json`, [verification-checklist.md](../product/verification-checklist.md), and the MVP scope in [E0](../product/E0-planning-and-decisions.md). If anything in scope is missing, add a milestone row, set it `todo`, and go back to the loop.
2. Set `status` to `mvp_complete`.
3. Run REL.M2 (push `main` to `origin`, no PR) only after verify passes.

## Verification contract (`scripts/verify.sh`)

| Stage | What it runs |
|-------|--------------|
| lint | `php -l` on every `*.php` using MAMP PHP 7.4 CLI if present, else `php` |
| js unit | `node --test tests/js/` (built-in runner, no npm deps) |
| php unit | `php tests/php/run.php` |
| http | curl `index.php` and every `api/*.php`: HTTP 200, JSON endpoints parse as JSON |
| smoke | `node tests/smoke/smoke.mjs`: headless Chrome via DevTools protocol, fresh profile, loads app, asserts 0 console errors / exceptions and runs DOM assertions |

Set `SKIP_SMOKE=1` only when Chrome is unavailable (records a warning, not a pass).
