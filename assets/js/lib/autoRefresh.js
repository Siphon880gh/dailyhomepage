// One timer per page, with no overlapping requests or background-tab polling.
export function startAutoRefresh({
  intervalMs, refresh, canRefresh = () => true,
  page = document, now = () => Date.now(),
  schedule = setTimeout, cancel = clearTimeout,
}) {
  let lastAttempt = now();
  let running = false;
  let stopped = false;
  let timer;
  const arm = (delay) => {
    cancel(timer);
    if (!stopped) timer = schedule(tick, delay);
  };
  const tick = async () => {
    if (stopped || running) return;
    const remaining = intervalMs - (now() - lastAttempt);
    if (remaining > 0) { arm(remaining); return; }
    if (page.hidden || !canRefresh()) { arm(intervalMs); return; }
    running = true;
    cancel(timer);
    lastAttempt = now();
    try { await refresh(); } catch (e) { /* Module renders its error; retry on the next interval. */ }
    finally { running = false; arm(intervalMs); }
  };
  arm(intervalMs);
  page.addEventListener('visibilitychange', tick);
  return () => {
    stopped = true;
    cancel(timer);
    page.removeEventListener('visibilitychange', tick);
  };
}
