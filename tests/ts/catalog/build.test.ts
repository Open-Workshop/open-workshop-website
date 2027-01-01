import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardLink, requestedFile, selectionUrl } from '../../../src/lib/builds/selection.ts';

test('catalog passes both stable identifiers to the mod page', () => {
  const card = { kind: 'mod', id: 8, versionId: 31, buildId: 91 } as const;
  const link = cardLink(card);
  assert.equal(link, '/mod/8?version=31&build=91');
  const url = new URL(link, 'https://example.test');
  assert.deepEqual(requestedFile(url.searchParams), { version: 31, build: 91 });
  assert.equal(cardLink({ kind: 'mod', id: 8 }), '/mod/8');
  assert.equal(cardLink({ kind: 'modpack', id: 8 }), '/modpack/8');
  assert.equal(cardLink({ kind: 'game', id: 8 }), '/?kind=mod&game=8');
});

test('switching files keeps the existing URL context and replaces both identifiers', () => {
  const url = selectionUrl('https://example.test/mod/3?lang=en&build=77&version=48#mods', {
    version_id: 7,
    id: 51,
  });
  assert.equal(url.searchParams.get('lang'), 'en');
  assert.equal(url.hash, '#mods');
  assert.deepEqual(requestedFile(url.searchParams), { version: 7, build: 51 });
});

test('never silently download the default file for ambiguous or malformed pins', () => {
  for (const q of [
    'version=2&build=1&build=2',
    'version=0',
    'version=',
    'build=3.0',
    'build=2147483648',
    'build=-7',
    'version=NaN',
  ]) {
    assert.equal(requestedFile(new URLSearchParams(q)), null);
  }
  assert.deepEqual(requestedFile(new URLSearchParams('build=19')), {
    version: undefined,
    build: 19,
  });
});
