import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeError, isBrowserError, pageTrace } from '../../../src/lib/browser-errors.ts';

const origin = 'https://example.test';
const url = new URL('/mod/127352/edit?tab=access', origin);
const traceId = 'c40f9a64021d268a53174b4783fac48c';
const spanId = '390405e9986c9b6f';
const parent = '00-' + traceId + '-' + spanId + '-01';
const entry = (name: string, value = parent, entryType = 'resource') => ({
  name,
  entryType,
  serverTiming: [{ name: 'ow', description: value }],
});

test('only use the trace of the matching document or Svelte data request', () => {
  const data = origin + '/mod/127352/edit/__data.json?tab=access&x-sveltekit-invalidated=01';
  const expected = { traceId, spanId, traceFlags: 1, isRemote: true };
  assert.deepEqual(pageTrace(url, [entry(url.href, parent, 'navigation')]), expected);
  assert.deepEqual(pageTrace(url, [entry(data)]), expected);
  for (const invalid of [
    entry(data.replace('access', 'other')),
    entry(data.replace('127352', '44')),
    entry(data.replace('example.test', 'else.test')),
    entry(data, 'invalid'),
    entry(data, parent.replace(traceId, '0'.repeat(32))),
    entry(data, parent.replace(spanId, '0'.repeat(16))),
  ])
    assert.equal(pageTrace(url, [invalid]), undefined);
});

test('the browser report carries a Svelte code and build location, no input values', () => {
  const error = new Error('private data https://svelte.dev/e/each_key_duplicate');
  error.stack =
    'at fn (' + origin + '/_app/immutable/chunks/abc-2.js:3:45)\nhttps://else.test/private';
  const safe = describeError(error, origin);
  assert.deepEqual(safe, { type: 'svelte.each_key_duplicate', frame: 'chunks/abc-2.js:3:45' });
  const report = { ...safe, route: '/[kind=entity]/[id=integer]/edit', status: 500 };
  assert.equal(isBrowserError(report), true);
  for (const change of [
    { type: 'raw error' },
    { frame: origin + '/secret' },
    { route: '/login?secret=1' },
    { status: 403 },
  ])
    assert.equal(isBrowserError({ ...report, ...change }), false);
  assert.deepEqual(describeError(new TypeError('secret'), origin), {
    type: 'TypeError',
    frame: '',
  });
});
