import type { Translator } from '#lib/i18n/messages.ts';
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

export function relationLabel(relation: NonNullable<CatalogQuery['relation']>, t: Translator) {
  if (relation.kind === 'required') return t('Обязательные зависимости билда #{0}', relation.build);
  if (relation.kind === 'optional')
    return t('Необязательные зависимости билда #{0}', relation.build);
  return t('Конфликты билда #{0}', relation.build);
}

export function filterChips(
  query: CatalogQuery,
  tags: Label[],
  genres: Label[],
  mods: Label[],
  t: Translator = (text) => text,
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (query.name) chips.push({ label: query.name, search: true, remove: { name: null } });
  function group(key: string, ids: number[], list: Label[], prefix = '', missing?: string) {
    const labels = new Map(list.map((item) => [item.id, item.name]));
    for (const id of ids) {
      const name = labels.get(id);
      chips.push({
        label: name ? prefix + name : (missing ?? prefix + '#' + id),
        remove: { [key]: ids.filter((value) => value !== id).join(',') || null },
      });
    }
  }
  if (query.kind === 'game') {
    if (query.gameType !== 'all')
      chips.push({
        label: query.gameType === 'app' ? t('Приложения') : t('Игры'),
        remove: { game_type: null, types: null },
      });
    group('genres', query.genres, genres, '', t('Недоступный жанр'));
    return chips;
  }
  group('tags', query.tags, tags, '', t('Недоступный тег'));
  group(
    'excluded_tags',
    query.excludedTags,
    tags,
    t('Без тега '),
    t('Недоступный исключённый тег'),
  );
  if (query.adult !== 0)
    chips.push({
      label: query.adult === 1 ? t('Только 18+') : t('Без и с 18+'),
      remove: { adult: null },
    });
  if (query.kind === 'mod') {
    if (query.relation)
      chips.push({
        label: relationLabel(query.relation, t),
        remove: { relation_build_id: null, relation_kind: null },
      });
    if (query.independent)
      chips.push({ label: t('Независимые моды'), remove: { independents: null, depen: null } });
    else {
      group('dependencies', query.dependencies, mods, t('Нужен '));
      group('excluded_dependencies', query.excludedDependencies, mods, t('Без зависимости от '));
    }
    group('excluded_conflicts', query.excludedConflicts, mods, t('Без конфликта с '));
    for (const [key, label, min, max] of [
      ['size_direct', t('Вес архива'), query.directMin, query.directMax],
      ['size_torrent', t('Через торрент'), query.torrentMin, query.torrentMax],
      ['size_unpacked', t('Вес мода'), query.unpackedMin, query.unpackedMax],
    ] as const) {
      if (min !== undefined || max !== undefined)
        chips.push({ label, remove: { [key + '_min']: null, [key + '_max']: null } });
    }
  }
  return chips;
}
