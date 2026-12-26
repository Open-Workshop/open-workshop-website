import type { CatalogQuery } from './query.ts';

interface Label {
  id: number;
  name: string;
}
export interface FilterChip {
  label: string;
  remove: Record<string, string | null>;
  search?: boolean;
}

export function filterChips(
  query: CatalogQuery,
  tags: Label[],
  genres: Label[],
  mods: Label[],
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (query.name) chips.push({ label: query.name, search: true, remove: { name: null } });
  function group(key: string, ids: number[], list: Label[], prefix = '') {
    const labels = new Map(list.map((item) => [item.id, item.name]));
    for (const id of ids)
      chips.push({
        label: prefix + (labels.get(id) ?? '#' + id),
        remove: { [key]: ids.filter((value) => value !== id).join(',') || null },
      });
  }
  if (query.kind === 'game') {
    if (query.gameType !== 'all')
      chips.push({
        label: query.gameType === 'app' ? 'Приложения' : 'Игры',
        remove: { game_type: null, types: null },
      });
    group('genres', query.genres, genres);
    return chips;
  }
  group('tags', query.tags, tags);
  group('excluded_tags', query.excludedTags, tags, 'Без тега ');
  if (query.adult !== 0)
    chips.push({
      label: query.adult === 1 ? 'Только 18+' : 'Без и с 18+',
      remove: { adult: null },
    });
  if (query.kind === 'mod') {
    if (query.independent)
      chips.push({ label: 'Независимые моды', remove: { independents: null, depen: null } });
    else {
      group('dependencies', query.dependencies, mods, 'Нужен ');
      group('excluded_dependencies', query.excludedDependencies, mods, 'Без зависимости от ');
    }
    group('excluded_conflicts', query.excludedConflicts, mods, 'Без конфликта с ');
    for (const [key, label, min, max] of [
      ['size_direct', 'Вес архива', query.directMin, query.directMax],
      ['size_torrent', 'Через торрент', query.torrentMin, query.torrentMax],
      ['size_unpacked', 'Вес мода', query.unpackedMin, query.unpackedMax],
    ] as const) {
      if (min !== undefined || max !== undefined)
        chips.push({ label, remove: { [key + '_min']: null, [key + '_max']: null } });
    }
  }
  return chips;
}
