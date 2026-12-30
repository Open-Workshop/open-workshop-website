const assert = require('node:assert/strict');
const { test } = require('node:test');
const { measureActiveTime } = require('../../../static/_app/ow-active-v1.js');

function setup(t, foreground = true) {
  const events = [];
  let focused = foreground;
  const doc = Object.assign(new EventTarget(), {
    hasFocus: () => focused,
    visibilityState: foreground ? 'visible' : 'hidden',
  });
  const win = new EventTarget();
  let now = 0;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(performance, 'now', () => now);
  Object.assign(globalThis, { document: doc, window: win });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  });
  measureActiveTime((ms) => events.push(ms));
  return {
    events,
    tick(ms) {
      now += ms;
      t.mock.timers.tick(ms);
    },
    emit(type) {
      if (type === 'blur' || type === 'focus') focused = type === 'focus';
      win.dispatchEvent(new Event(type));
    },
    visible(state) {
      doc.visibilityState = state ? 'visible' : 'hidden';
      doc.dispatchEvent(new Event('visibilitychange'));
    },
    input() {
      doc.dispatchEvent(new Event('keydown'));
    },
  };
}

test('overlapping blur, visibility and pagehide signals flush just once', (t) => {
  const tab = setup(t);
  tab.tick(1700);
  tab.emit('blur');
  tab.visible(false);
  tab.emit('pagehide');
  tab.tick(120000);
  tab.input();
  tab.emit('pageshow');
  tab.visible(true);
  tab.tick(5000);
  tab.emit('focus');
  tab.tick(800);
  tab.emit('pagehide');
  assert.deepEqual(tab.events, [1700, 800]);
});

test('hidden documents stay silent until visible and focused', (t) => {
  const tab = setup(t, false);
  tab.tick(80000);
  tab.emit('focus');
  tab.tick(30000);
  tab.visible(true);
  tab.tick(1200);
  tab.visible(false);
  tab.tick(100000);
  assert.deepEqual(tab.events, [1200]);
});

test('checkpoints contain deltas, expire on idle and resume at the next input', (t) => {
  const tab = setup(t);
  tab.tick(25000);
  tab.input();
  tab.tick(5000);
  tab.tick(30000);
  tab.tick(25000);
  tab.tick(120000);
  tab.input();
  tab.tick(321);
  tab.emit('blur');
  assert.deepEqual(tab.events, [30000, 30000, 25000, 321]);
});

test('suspended timers cannot count more than a minute or open another session', (t) => {
  const tab = setup(t);
  tab.tick(240000);
  tab.input();
  tab.tick(1900000);
  tab.emit('pagehide');
  assert.deepEqual(tab.events, [60000]);
});
