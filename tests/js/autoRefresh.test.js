import test from 'node:test';
import assert from 'node:assert/strict';
import { startAutoRefresh } from '../../assets/js/lib/autoRefresh.js';

function harness(refresh) {
  let time = 0, id = 0, calls = 0, ready = true;
  const timers = new Map();
  const page = new EventTarget();
  page.hidden = false;
  const stop = startAutoRefresh({
    intervalMs: 300000, page, now: () => time,
    canRefresh: () => ready,
    refresh: async () => { calls++; if (refresh) await refresh(); },
    schedule: (fn, delay) => { timers.set(++id, { fn, delay }); return id; },
    cancel: (timer) => timers.delete(timer),
  });
  return {
    page, stop, timers, get calls() { return calls; },
    setTime: (next) => { time = next; },
    setReady: (next) => { ready = next; },
    async fire() { const [key, timer] = timers.entries().next().value; timers.delete(key); await timer.fn(); },
    async visible() { page.hidden = false; page.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setImmediate(r)); },
  };
}

test('refreshes every five minutes and maintains only one timer', async () => {
  const h = harness();
  assert.equal([...h.timers.values()][0].delay, 300000);
  h.setTime(299999); await h.fire();
  assert.equal(h.calls, 0);
  h.setTime(300000); await h.fire();
  assert.equal(h.calls, 1);
  h.setTime(600000); await h.fire();
  assert.equal(h.calls, 2);
  assert.equal(h.timers.size, 1);
  h.stop();
  assert.equal(h.timers.size, 0);
});

test('pauses hidden tabs, catches up on return, and defers unavailable or edited modules', async () => {
  const h = harness();
  h.page.hidden = true;
  h.setTime(300000); await h.fire();
  assert.equal(h.calls, 0);
  h.setTime(420000); await h.visible();
  assert.equal(h.calls, 1);
  assert.equal([...h.timers.values()][0].delay, 300000);
  await h.visible();
  assert.equal(h.calls, 1, 'visibility does not cause duplicate fetches');
  h.setReady(false); h.setTime(720000); await h.fire();
  assert.equal(h.calls, 1);
  h.setReady(true); h.setTime(1020000); await h.fire();
  assert.equal(h.calls, 2);
  h.stop();
});

test('does not overlap requests or spin on failure', async () => {
  let finish;
  const h = harness(() => new Promise((resolve) => { finish = resolve; }));
  h.setTime(300000);
  const pending = h.fire();
  await h.visible();
  assert.equal(h.calls, 1);
  h.stop(); finish(); await pending;
  assert.equal(h.timers.size, 0, 'completion after stop cannot restart the timer');
  const failing = harness(() => { throw new Error('offline'); });
  failing.setTime(300000); await failing.fire();
  assert.equal(failing.calls, 1);
  assert.equal([...failing.timers.values()][0].delay, 300000);
  failing.stop();
});
