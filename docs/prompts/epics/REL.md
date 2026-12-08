# REL — Release

## REL.M1

**Goal:** `README.md` opening with Weng's author block (REPO_NAME = `dailyhomepage`), short description, then Features, Setup (MAMP URL, `config.php` + API keys, Chrome history notes), Usage, Verification, with screenshots captured by `tests/smoke/screenshot.mjs` into `docs/screenshots/`.

**Verify:** README and screenshots exist and are non-empty; `verify.sh` passes.

## REL.M2

**Goal:** Weng explicitly asked: push directly to `main`, no PR. `git push origin main`. Never open a PR. If push fails, record the exact error as `needs_human`.
