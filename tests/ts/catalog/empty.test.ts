import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCatalog } from '../../../src/lib/catalog/query.ts';
import { filterChips } from '../../../src/lib/catalog/empty.ts';

function chips(search: string) {
  return filterChips(
    parseCatalog(new URLSearchParams(search)),
    [
      { id: 4, name: '1.4' },
      { id: 5, name: 'Translation' },
    ],
    [{ id: 7, name: 'RPG' }],
    [{ id: 3, name: 'Harmony' }],
  );
}

test('removing a tag from an empty search keeps the other tag and the search term', () => {
  const active = chips('game=2&name=Harmony&tags=4,5&tags=4&excluded_tags=19');
  assert.deepEqual(active, [
    { label: 'Harmony', search: true, remove: { name: null } },
    { label: '1.4', remove: { tags: '5' } },
    { label: 'Translation', remove: { tags: '4' } },
    { label: 'Недоступный исключённый тег', remove: { excluded_tags: null } },
  ]);
});

test('unavailable tag and genre filters remain removable without exposing internal IDs', () => {
  assert.deepEqual(chips('game=2&tags=19'), [{ label: 'Недоступный тег', remove: { tags: null } }]);
  assert.deepEqual(chips('kind=game&genres=42'), [
    { label: 'Недоступный жанр', remove: { genres: null } },
  ]);
});

test('inactive dependency filters are skipped and both range ends clear together', () => {
  const active = chips(
    'kind=mod&dependencies=3&excluded_dependencies=7&depen=yes&excluded_conflicts=3&size_direct_min=0&size_direct_max=35',
  );
  assert.deepEqual(
    active.map((chip) => chip.remove),
    [
      { independents: null, depen: null },
      { excluded_conflicts: null },
      { size_direct_min: null, size_direct_max: null },
    ],
  );
});

test('an empty collection has no filters and game searches use their own filters', () => {
  assert.deepEqual(chips('game=2&kind=modpack&sort=-rating'), []);
  assert.deepEqual(chips('kind=game&genres=7&types=app&tags=4'), [
    { label: 'Приложения', remove: { game_type: null, types: null } },
    { label: 'RPG', remove: { genres: null } },
  ]);
});
