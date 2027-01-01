import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalDestination, mirrorKey, validMirrorKey } from '../../../src/lib/external-links.ts';

const local = ['https://openworkshop.miskler.ru', 'https://storage.openworkshop.miskler.ru'];
const steam = 'https://steamcommunity.com/sharedfiles/filedetails/?id=2205830590';
test('leaves navigation, downloads and non-web protocols alone', () => {
  for (const href of [
    local[0] + '/mod/3',
    local[1] + '/download/4',
    'mailto:test@example.org',
    'data:,test',
    'bad',
  ])
    assert.equal(externalDestination(href, local), null);
  const github = 'https://github.com/Open-Workshop';
  assert.equal(externalDestination(github, local)?.href, github);
  assert.equal(mirrorKey(new URL(github)), null);
});

test('only sends the mirror and its exact source ID to the catalog', () => {
  for (const href of [
    steam,
    steam + '&l=english#comments',
    'https://www.steamcommunity.com/workshop/filedetails?id=2205830590',
    'https://steamcommunity.com/linkfilter/?u=' + encodeURIComponent(steam),
  ]) {
    const target = externalDestination(href, local);
    assert.ok(target);
    assert.deepEqual(mirrorKey(target), { source: 'steam', id: '2205830590' });
  }
  assert.deepEqual(
    mirrorKey(new URL('https://mods.factorio.com/mod/Some%20Name_2/downloads?from=1')),
    { source: 'factorio', id: 'Some Name_2' },
  );
});

test('does not suggest a local result for ambiguous or unrelated destinations', () => {
  for (const href of [
    steam + '&id=3',
    steam + 'x',
    steam.replace('.com/', '.com.example/'),
    steam.replace('.com/', '.com@another.example/'),
    steam.replace('.com/', '.com:8080/'),
    'https://mods.factorio.com/mod/a%2Fb',
    'https://mods.factorio.com/mod/%ff',
    'https://mods.factorio.com/mod/../foo',
    'https://store.steampowered.com/app/3/',
  ])
    assert.equal(mirrorKey(new URL(href)), null);
  assert.equal(validMirrorKey('steam', '1&name=value'), null);
  assert.equal(validMirrorKey('unknown', '1'), null);
  assert.equal(validMirrorKey('factorio', '..'), null);
});
