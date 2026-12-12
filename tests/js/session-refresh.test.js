const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../website/assets/scripts/session-refresh.js'), 'utf8');

function makeTab(cookies, locks, fetch, authenticated = false) {
  const listeners = {};
  const documentEvents = [];
  let reloads = 0;
  const window = {
    navigator: { locks },
    location: { reload() { reloads += 1; } },
    addEventListener(name, fn) { listeners[name] = fn; },
    OWCore: {
      getApiPaths: () => ({ session: { refresh: { method: 'POST', path: '/sessions/current/refresh' } } }),
      apiUrl: value => `https://api.example${value}`,
    },
  };
  const document = { body: { dataset: { sessionAuthenticated: String(authenticated) } }, addEventListener() {}, dispatchEvent(event) { documentEvents.push(event.type); } };
  const CookieManager = { has: name => Boolean(cookies[name]) };
  vm.runInNewContext(source, { window, document, CookieManager, fetch, Promise, Event });
  return { window, listeners, documentEvents, reloads: () => reloads };
}

test('refreshes an expired access cookie and reloads the anonymous page', async () => {
  const cookies = { loginJS: true };
  const calls = [];
  const tab = makeTab(cookies, null, async (url, options) => {
    calls.push({ url, options });
    cookies.accessJS = true;
    return { ok: true };
  });
  assert.equal(await tab.window.OWSession.ensure(), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tab.reloads(), 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.example/sessions/current/refresh');
  assert.equal(calls[0].options.credentials, 'include');
});

test('two tabs serialize refresh and do not rotate the same cookie twice', async () => {
  const cookies = { loginJS: true };
  let queue = Promise.resolve();
  const locks = { request(_name, fn) { const result = queue.then(fn); queue = result.catch(() => {}); return result; } };
  let calls = 0;
  const fetch = async () => { calls += 1; await Promise.resolve(); cookies.accessJS = true; return { ok: true }; };
  const first = makeTab(cookies, locks, fetch);
  const second = makeTab(cookies, locks, fetch);
  assert.deepEqual(await Promise.all([first.window.OWSession.ensure(), second.window.OWSession.ensure()]), [true, true]);
  assert.equal(calls, 1);
});

test('failed refresh does not clear credentials or reload the page', async () => {
  const cookies = { loginJS: true };
  const tab = makeTab(cookies, null, async () => ({ ok: false }));
  assert.equal(await tab.window.OWSession.ensure(), false);
  await Promise.resolve();
  assert.equal(tab.reloads(), 0);
  assert.equal(cookies.loginJS, true);
});

test('an anonymous visitor does not issue a refresh request', async () => {
  let calls = 0;
  const tab = makeTab({}, null, async () => { calls += 1; return { ok: false }; });
  assert.equal(await tab.window.OWSession.ensure(), false);
  assert.equal(calls, 0);
});

test('a rejected refresh is reported once and is not retried on every request', async () => {
  const cookies = { loginJS: true };
  let calls = 0;
  const locks = { request(_name, fn) { return Promise.resolve().then(fn); } };
  const tab = makeTab(cookies, locks, async () => { calls += 1; return { ok: false, status: 401 }; });
  assert.equal(await tab.window.OWSession.ensure(), false);
  assert.equal(await tab.window.OWSession.ensure(), false);
  assert.equal(calls, 1);
  assert.deepEqual(tab.documentEvents, ['ow:session-refresh-rejected']);
});

test('a successful response without a usable cookie does not cause a reload loop', async () => {
  const cookies = { loginJS: true };
  let calls = 0;
  const tab = makeTab(cookies, null, async () => { calls += 1; return { ok: true, status: 200 }; });
  assert.equal(await tab.window.OWSession.ensure(), false);
  assert.equal(await tab.window.OWSession.ensure(), false);
  assert.equal(calls, 1);
  assert.equal(tab.reloads(), 0);
});
