<?php
// GET -> { ok, hash, seed: { categories[], items[] } | null }  from private/status-checkers.json (gitignored).
require_once dirname(__DIR__) . '/server/bootstrap.php';
require_once dirname(__DIR__) . '/server/status_checkers_seed.php';

dh_json(scs_seed_read(dirname(__DIR__) . '/private/status-checkers.json'));
