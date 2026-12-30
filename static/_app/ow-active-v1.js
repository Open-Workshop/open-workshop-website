// Both website versions import this file through nginx's /_app/ route.
// Only elapsed milliseconds are reported. No input values or persistent tab IDs.
const idleMs = 60_000;
const checkpointMs = 30_000;

export function measureActiveTime(report) {
  let start;
  let lastInput;
  let timer;
  let away = false;

  function foreground() {
    return !away && document.visibilityState === 'visible' && document.hasFocus();
  }

  function flush(now) {
    if (start === undefined) return;
    clearTimeout(timer);
    const elapsed = Math.round(Math.min(now, lastInput + idleMs) - start);
    start = undefined;
    // Do not attribute a suspended tab's stale timer to a later Rybbit session.
    if (elapsed > 0 && now - lastInput < 30 * 60_000) report(elapsed);
  }

  function begin(now) {
    start = now;
    timer = setTimeout(checkpoint, Math.min(checkpointMs, lastInput + idleMs - now));
  }

  function checkpoint() {
    const now = performance.now();
    flush(now);
    if (foreground() && now < lastInput + idleMs) begin(now);
  }

  function activity() {
    if (!foreground()) return;
    const now = performance.now();
    if (start !== undefined && now >= lastInput + idleMs) flush(now);
    lastInput = now;
    if (start === undefined) begin(now);
  }

  function stop() {
    flush(performance.now());
  }

  function sync() {
    if (foreground()) activity();
    else stop();
  }

  window.addEventListener('focus', sync);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => {
    away = true;
    stop();
  });
  window.addEventListener('pageshow', () => {
    away = false;
    sync();
  });
  for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    document.addEventListener(event, activity, { capture: true, passive: true });
  }
  sync();
}
