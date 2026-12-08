#!/usr/bin/env bash
# Runs every automated check for Daily Homepage. Exit 0 = all passed.
set -u
cd "$(dirname "$0")/.."
BASE_URL="${BASE_URL:-http://localhost:8888/weng/app/dailyhomepage/}"
export BASE_URL
PHP74=/Applications/MAMP/bin/php/php7.4.33/bin/php
if [ -x "$PHP74" ]; then PHP="$PHP74"; else PHP="$(command -v php)"; fi
CHROME_BIN="${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
fails=0
pass() { echo "PASS $1"; }
failed() { echo "FAIL $1"; fails=$((fails + 1)); }

echo "== lint (php -l with $("$PHP" -r 'echo PHP_VERSION;'))"
lint_ok=1
while IFS= read -r f; do
  out=$("$PHP" -l "$f" 2>&1) || { echo "$out"; lint_ok=0; }
done < <(find . -name '*.php' -not -path './.git/*' -not -path './node_modules/*')
[ $lint_ok = 1 ] && pass lint || failed lint

echo "== js unit (node --test)"
js_tests=$(ls tests/js/*.test.js 2>/dev/null)
if [ -n "$js_tests" ]; then
  if node --test --test-reporter=dot $js_tests; then pass "js unit"; else failed "js unit"; fi
else
  echo "(no js tests yet)"
fi

echo "== php unit"
if "$PHP" tests/php/run.php; then pass "php unit"; else failed "php unit"; fi

echo "== http"
http_check() { # path kind [method] [body] [required-json-key]
  local path="$1" kind="$2" method="${3:-GET}" body="${4:-}" key="${5:-}" tmp code
  tmp=$(mktemp)
  if [ "$method" = POST ]; then
    code=$(curl -s -o "$tmp" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data "$body" "$BASE_URL$path")
  else
    code=$(curl -s -o "$tmp" -w '%{http_code}' "$BASE_URL$path")
  fi
  if [ "$code" != 200 ]; then failed "http $method $path -> $code"; rm -f "$tmp"; return; fi
  if [ "$kind" = json ]; then
    if node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); if (process.argv[2] && !(process.argv[2] in j)) process.exit(2)' "$tmp" "$key" 2>/dev/null; then
      pass "http $method $path 200 json${key:+ (has $key)}"
    else
      failed "http $method $path invalid json: $(head -c 200 "$tmp")"
    fi
  else
    if grep -q '<main id="grid"' "$tmp"; then pass "http $path 200 html"; else failed "http $path missing app shell"; fi
  fi
  rm -f "$tmp"
}
http_check "index.php" html
http_check "" html
for f in api/*.php; do
  [ -e "$f" ] || continue
  if [ "$f" = api/history.php ]; then http_check "$f" json GET "" available; else http_check "$f" json GET "" ok; fi
done
[ -e api/history.php ] && http_check "api/history.php" json POST '{"targets":[{"id":"t1","url":"https://github.com/"}]}' results
[ -e api/stocks.php ] && http_check "api/stocks.php?symbols=AAPL" json GET "" ok
[ -e api/weather.php ] && http_check "api/weather.php?city=New%20York&unit=c" json GET "" ok

echo "== docs"
if [ -e README.md ]; then
  docs_ok=1
  head -1 README.md | grep -q '^By Weng (Weng Fei Fung)$' || { echo "README missing author line"; docs_ok=0; }
  grep -q 'REPO_NAME' README.md && { echo "README still has REPO_NAME"; docs_ok=0; }
  for img in $(grep -o 'docs/screenshots/[A-Za-z0-9_-]*\.png' README.md | sort -u); do
    [ -s "$img" ] || { echo "missing screenshot $img"; docs_ok=0; }
  done
  [ $docs_ok = 1 ] && pass docs || failed docs
fi

echo "== smoke (headless Chrome)"
if [ "${SKIP_SMOKE:-0}" = 1 ]; then
  echo "WARN smoke skipped (SKIP_SMOKE=1)"
elif [ ! -x "$CHROME_BIN" ]; then
  echo "WARN smoke skipped (Chrome not found at $CHROME_BIN)"
else
  if CHROME_BIN="$CHROME_BIN" node tests/smoke/smoke.mjs; then pass smoke; else failed smoke; fi
fi

echo
if [ $fails = 0 ]; then echo "VERIFY OK"; exit 0; else echo "VERIFY FAILED ($fails)"; exit 1; fi
