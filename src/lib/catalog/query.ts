import type { CatalogKind } from '#lib/api/types.ts';

export const PAGE_SIZE = 30;
const allowedSort = {
  mod: [
    'downloads',
    'name',
    'rating',
    'size_direct',
    'size_torrent',
    'size_unpacked',
    'created_at',
    'file_date',
    'updated_at',
    'dependents_count',
  ],
  game: ['mods_downloads', 'mods_count', 'name', 'created_at'],
  modpack: ['downloads', 'name', 'rating', 'created_at', 'updated_at'],
};
export function positiveId(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}
function numericList(params: URLSearchParams, name: string) {
  return [
    ...new Set(
      params
        .getAll(name)
        .flatMap((v) => v.split(/[,_]/))
        .map(positiveId)
        .filter((v): v is number => v !== undefined),
    ),
  ];
}
export const RELATION_PREVIEW = 10;
export type RelationCategory = 'required' | 'optional' | 'conflicts';
export function relationCatalogLink(
  game: number | null | undefined,
  build: number,
  kind: RelationCategory,
) {
  const params = new URLSearchParams({ kind: 'mod' });
  if (game) params.set('game', String(game));
  params.set('relation_build_id', String(build));
  params.set('relation_kind', kind);
  return '/?' + params;
}

export function catalogKind(params: URLSearchParams): CatalogKind {
  const kind = params.get('kind');
  if (kind === 'game' || kind === 'mod' || kind === 'modpack') return kind;
  if (params.get('sgame') === 'yes') return 'game';
  return params.get('catalog_kind') === 'modpack'
    ? 'modpack'
    : params.has('game') || params.get('sgame') === 'no'
      ? 'mod'
      : 'game';
}
export function parseCatalog(params: URLSearchParams, authorId?: number, forcedKind?: CatalogKind) {
  const kind = forcedKind ?? catalogKind(params);
  let rawSort = params.get('sort') ?? '';
  const sortAliases: Record<string, string> = {
    creation: 'created_at',
    mods: 'mods_count',
    plugins_count: 'dependents_count',
    update: 'file_date',
    ...(kind === 'game' ? { downloads: 'mods_downloads' } : {}),
  };
  const sortField = rawSort.replace(/^-/, '');
  if (sortAliases[sortField])
    rawSort = (rawSort.startsWith('-') ? '-' : '') + sortAliases[sortField];
  const sort = allowedSort[kind].includes(rawSort.replace(/^-/, '').toLowerCase())
    ? rawSort.toLowerCase()
    : kind === 'game'
      ? '-mods_downloads'
      : '-downloads';
  const page = Number(params.get('page') ?? 0);
  const game = positiveId(params.get('game') ?? params.get('game_id'));
  const source = positiveId(params.get('relation_build_id'));
  const category = params.get('relation_kind');
  const relation: { build: number; kind: RelationCategory } | undefined =
    kind === 'mod' &&
    source &&
    source <= 2147483647 &&
    (category === 'required' || category === 'optional' || category === 'conflicts')
      ? { build: source, kind: category }
      : undefined;
  const author = authorId ?? positiveId(params.get('author_id') ?? params.get('user'));
  const adult = Number(params.get('adult') ?? 0);
  const size = (name: string) => {
    const raw = params.get(name);
    if (raw === null || !/^\d+$/.test(raw)) return undefined;
    const n = Number(raw);
    return Number.isSafeInteger(n) ? n : undefined;
  };
  function range(name: string) {
    const min = size(name + '_min');
    const max = size(name + '_max');
    return min !== undefined && max !== undefined && min > max ? [max, min] : [min, max];
  }
  const [directMin, directMax] = range('size_direct');
  const [torrentMin, torrentMax] = range('size_torrent');
  const [unpackedMin, unpackedMax] = range('size_unpacked');
  return {
    kind,
    sort,
    page: Number.isSafeInteger(page) && page >= 0 ? page : 0,
    game,
    author,
    name: (params.get('name') ?? '').trim().slice(0, 128),
    adult: [-1, 0, 1].includes(adult) ? adult : 0,
    showNotPublic: params.get('show_not_public') === 'true' && author !== undefined,
    tags: numericList(params, 'tags'),
    excludedTags: numericList(params, 'excluded_tags'),
    ...(relation ? { relation } : {}),
    dependencies: numericList(params, 'dependencies'),
    excludedDependencies: numericList(params, 'excluded_dependencies'),
    excludedConflicts: numericList(params, 'excluded_conflicts'),
    independent: params.get('independents') === 'yes' || params.get('depen') === 'yes',
    genres: numericList(params, 'genres'),
    gameType: params.get('game_type') ?? params.get('types') ?? 'all',
    directMin,
    directMax,
    torrentMin,
    torrentMax,
    unpackedMin,
    unpackedMax,
  };
}
export type CatalogQuery = ReturnType<typeof parseCatalog>;

export function profileGamePickerLink(url: Pick<URL, 'pathname' | 'search'>) {
  const params = new URLSearchParams({ select_game: '1' });
  if (url.search) params.set('return_query', url.search.slice(1));
  return url.pathname + '?' + params;
}

export function profileGamePickerReturn(url: Pick<URL, 'pathname' | 'search'>) {
  const search = new URLSearchParams(url.search).get('return_query');
  return url.pathname + (search ? '?' + search : '');
}

export function gameFilterLink(url: Pick<URL, 'pathname' | 'search'>, gameId?: number) {
  const current = new URLSearchParams(url.search);
  const params = new URLSearchParams(current.get('return_query') ?? '');
  for (const key of [
    'game',
    'game_id',
    'page',
    'tags',
    'excluded_tags',
    'dependencies',
    'excluded_dependencies',
    'excluded_conflicts',
    'relation_build_id',
    'relation_kind',
  ]) {
    params.delete(key);
  }
  params.delete('select_game');
  params.delete('return_query');
  if (gameId) params.set('game', String(gameId));
  const search = params.toString();
  return url.pathname + (search ? '?' + search : '');
}
