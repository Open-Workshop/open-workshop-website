import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCatalog, catalogKind } from '../../../src/lib/catalog/query.ts';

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
  assert.equal(query.sort, '-file_updated_at');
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
