import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCatalog,
  relationCatalogLink,
  catalogKind,
  gameFilterLink,
  profileGamePickerLink,
  profileGamePickerReturn,
} from '../../../src/lib/catalog/query.ts';

test('changing games preserves the author collection and clears game-specific filters', () => {
  const url = new URL(
    'https://example.test/user/1/mods?game_id=2&tags=7&dependencies=4&show_not_public=true&page=3&sort=-rating',
  );
  const picker = new URL(profileGamePickerLink(url), url);
  assert.equal(picker.pathname, '/user/1/mods');
  assert.equal(picker.searchParams.get('select_game'), '1');
  assert.equal(profileGamePickerReturn(picker), url.pathname + url.search);
  picker.searchParams.set('name', 'Factorio');
  assert.equal(gameFilterLink(picker, 5), '/user/1/mods?show_not_public=true&sort=-rating&game=5');
  assert.equal(gameFilterLink(picker), '/user/1/mods?show_not_public=true&sort=-rating');
  assert.equal(
    gameFilterLink(new URL('https://example.test/user/1/modpacks?select_game=1'), 5),
    '/user/1/modpacks?game=5',
  );
});

test('preserves links to games, mods and modpacks', () => {
  assert.equal(catalogKind(new URLSearchParams()), 'game');
  assert.equal(catalogKind(new URLSearchParams('sgame=no&game=2')), 'mod');
  assert.equal(catalogKind(new URLSearchParams('catalog_kind=modpack&game=2')), 'modpack');
  assert.equal(catalogKind(new URLSearchParams('kind=game&game=2')), 'game');
});
test('normalizes old sort and list syntax into Manager filters', () => {
  const query = parseCatalog(
    new URLSearchParams(
      'sgame=no&game=2&sort=-update&tags=1_2,2&excluded_tags=3&size_direct_min=1024',
    ),
  );
  assert.equal(query.sort, '-file_date');
  assert.deepEqual(query.tags, [1, 2]);
  assert.deepEqual(query.excludedTags, [3]);
  assert.equal(query.directMin, 1024);
});
test('ignores malformed numeric filters and limits closed catalog to author', () => {
  const query = parseCatalog(
    new URLSearchParams(
      'kind=mod&page=-2&tags=0,x,-4,9&size_direct_max=bad&adult=2&show_not_public=true',
    ),
  );
  assert.equal(query.page, 0);
  assert.deepEqual(query.tags, [9]);
  assert.equal(query.directMax, undefined);
  assert.equal(query.adult, 0);
  assert.equal(query.showNotPublic, false);
});
test('uses the profile route author rather than the query string', () => {
  const query = parseCatalog(
    new URLSearchParams('author_id=3&show_not_public=true'),
    17,
    'modpack',
  );
  assert.equal(query.author, 17);
  assert.equal(query.kind, 'modpack');
  assert.equal(query.showNotPublic, true);
});

test('normalizes reversed size bounds for old links', () => {
  const query = parseCatalog(
    new URLSearchParams(
      'kind=mod&size_direct_min=900&size_direct_max=100&size_torrent_min=512&size_unpacked_max=42',
    ),
  );
  assert.equal(query.directMin, 100);
  assert.equal(query.directMax, 900);
  assert.equal(query.torrentMin, 512);
  assert.equal(query.torrentMax, undefined);
  assert.equal(query.unpackedMin, undefined);
  assert.equal(query.unpackedMax, 42);
});

test('catalog follows outgoing links of the selected build and clears them on game change', () => {
  for (const kind of ['required', 'optional', 'conflicts'] as const) {
    const url = new URL(relationCatalogLink(27, 986, kind), 'https://example.test');
    assert.deepEqual(parseCatalog(url.searchParams).relation, { build: 986, kind });
    assert.equal(parseCatalog(url.searchParams).dependencies.length, 0);
    const picker = new URL(profileGamePickerLink(url), url);
    const other = new URL(gameFilterLink(picker, 28), url);
    assert.equal(parseCatalog(other.searchParams).relation, undefined);
  }
  assert.equal(
    parseCatalog(new URLSearchParams('kind=mod&relation_kind=optional')).relation,
    undefined,
  );
});
