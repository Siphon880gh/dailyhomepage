// Headless smoke test: loads the app in a fresh Chrome profile, asserts no console
// errors, and runs DOM checks for each milestone. Usage: node tests/smoke/smoke.mjs
import { launch, BASE_URL } from './cdp.mjs';

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('page loads and dh is ready', async (p) => p.evaluate('window.dh.ready === true'));

// E2.M2: always-Weng session + persistence
check('header greets Weng, no logout', async (p) =>
  p.evaluate(`document.getElementById('user-name').textContent === 'Weng' && !/log ?out/i.test(document.body.innerText)`));
check('setting persists across reload', async (p) => {
  await p.evaluate(`window.dh.db.setSetting('smoke', 42)`);
  await p.reload();
  return p.evaluate(`window.dh.db.getSetting('smoke').then((v) => v === 42)`);
});

// @checks-end

const p = await launch();
let fail = 0;
try {
  await p.goto(BASE_URL);
  for (const [name, fn] of checks) {
    try {
      const r = await fn(p);
      if (r === false) throw new Error('returned false');
      console.log('  ok   ' + name);
    } catch (e) {
      fail++;
      console.log('  FAIL ' + name + ': ' + e.message);
    }
  }
  if (p.errors.length) {
    fail++;
    console.log('  FAIL console errors:\n    ' + p.errors.join('\n    '));
  } else {
    console.log('  ok   no console errors');
  }
} catch (e) {
  fail++;
  console.log('  FAIL smoke setup: ' + e.message);
} finally {
  await p.close();
}
console.log(`${checks.length + 1} smoke checks, ${fail} failed`);
process.exit(fail ? 1 : 0);
