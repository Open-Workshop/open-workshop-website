import type { RequestEvent } from '@sveltejs/kit';
import type {
  CatalogCard,
  CatalogKind,
  Collection,
  Entity,
  Game,
  Resource,
  M,
} from '#lib/api/types.ts';
import { fallbackImage } from '#lib/config.ts';
import { PAGE_SIZE, parseCatalog } from '#lib/catalog/query.ts';
import { renderDescription } from './description.server';
import { requestClients, unwrap } from './upstream.server';

export function toCard(entity: Entity, kind: CatalogKind, resources: Resource[] = []): CatalogCard {
  const logo = [...(entity.resources ?? []), ...resources].find(
    (resource) => resource.type === 'logo' && resource.owner_id === entity.id,
  );
  const mod = kind === 'mod' ? (entity as M['ModRead']) : null;
  const game = kind === 'game' ? (entity as Game) : null;
  const common = entity as M['ModRead'] | M['ModpackRead'];
  return {
    id: entity.id,
    kind,
    name: entity.name,
    shortDescription: entity.short_description ?? '',
    shortHtml: renderDescription(entity.short_description, true),
    logo: logo?.url || fallbackImage,
    downloads: game?.mods_downloads ?? common.downloads ?? null,
    modsCount: game?.mods_count ?? null,
    rating: common.rating ?? null,
    sizeDirect: mod?.size_direct ?? null,
    sizeTorrent: mod?.size_torrent ?? null,
    sizeUnpacked: mod?.size_unpacked ?? null,
    gameId: common.game_id ?? null,
    visibility: kind === 'game' ? null : common.public,
  };
}
export async function fetchCatalog(
  event: RequestEvent,
  authorId?: number,
  forcedKind?: CatalogKind,
) {
  const params = parseCatalog(event.url.searchParams, authorId, forcedKind);
  const { manager } = requestClients(event);
  const common = {
    page_size: PAGE_SIZE,
    page: params.page,
    sort: params.sort,
    name: params.name || undefined,
  };
  let result: Collection<Entity>;
  if (params.kind === 'game') {
    result = unwrap(
      await manager.GET('/games', {
        params: {
          query: {
            ...common,
            types: params.gameType === 'all' ? undefined : [params.gameType],
            genre_ids: params.genres.length ? params.genres : undefined,
            include: ['short_description', 'statistics', 'resources'],
          },
        },
      }),
    );
  } else if (params.kind === 'modpack') {
    result = unwrap(
      await manager.GET('/modpacks', {
        params: {
          query: {
            ...common,
            game_id: params.game,
            author_id: params.author,
            adult: params.adult,
            show_not_public: params.showNotPublic,
            tags: params.tags,
            excluded_tags: params.excludedTags,
            include: ['short_description', 'resources'],
          },
        },
      }),
    );
  } else {
    result = unwrap(
      await manager.GET('/mods', {
        params: {
          query: {
            ...common,
            game_id: params.game,
            author_id: params.author,
            adult: params.adult,
            show_not_public: params.showNotPublic,
            tags: params.tags,
            excluded_tags: params.excludedTags,
            dependencies: params.independent ? undefined : params.dependencies.map(String),
            excluded_dependencies: params.independent
              ? undefined
              : params.excludedDependencies.map(String),
            excluded_conflicts: params.excludedConflicts,
            size_direct_min: params.directMin,
            size_direct_max: params.directMax,
            size_torrent_min: params.torrentMin,
            size_torrent_max: params.torrentMax,
            size_unpacked_min: params.unpackedMin,
            size_unpacked_max: params.unpackedMax,
            include: [
              'short_description',
              'resources',
              ...(params.independent ? ['dependencies' as const] : []),
            ],
          },
        },
      }),
    );
  }
  const ownerType =
    params.kind === 'game' ? 'games' : params.kind === 'modpack' ? 'modpacks' : 'mods';
  const missing = result.items
    .filter((entity) => entity.resources == null)
    .map((entity) => entity.id);
  let resources: Resource[] = [];
  if (missing.length)
    resources = unwrap(
      await manager.GET('/resources', {
        params: {
          query: {
            owner_type: ownerType,
            owner_ids: missing,
            types: ['logo'],
            page_size: PAGE_SIZE,
          },
        },
      }),
    ).items.filter((r): r is Resource => typeof r !== 'string');
  const items =
    params.kind === 'mod' && params.independent
      ? result.items.filter((entity) => !(entity as M['ModRead']).dependencies?.count)
      : result.items;
  return {
    items: items.map((entity) => toCard(entity, params.kind, resources)),
    pagination: result.pagination,
    query: params,
  };
}

export async function fetchCatalogFilters(
  event: RequestEvent,
  query: ReturnType<typeof parseCatalog>,
) {
  const { manager } = requestClients(event);
  const dependencyIds = [
    ...new Set([...query.dependencies, ...query.excludedDependencies, ...query.excludedConflicts]),
  ];
  const [game, tags, genres, feed, dependencies] = await Promise.all([
    query.game && query.kind !== 'game'
      ? manager
          .GET('/games/{game_id}', {
            params: { path: { game_id: query.game }, query: { include: ['resources'] } },
          })
          .then(unwrap)
      : null,
    query.kind !== 'game' && query.game
      ? manager
          .GET('/tags', {
            params: { query: { game_id: query.game, page_size: 50, include: ['group'] } },
          })
          .then(unwrap)
      : null,
    query.kind === 'game'
      ? manager.GET('/genres', { params: { query: { page_size: 50 } } }).then(unwrap)
      : null,
    query.kind === 'mod'
      ? manager
          .GET('/mods/feed', {
            params: {
              query: {
                game: query.game,
                author_id: query.author,
                show_not_public: query.showNotPublic,
              },
            },
          })
          .then(unwrap)
      : null,
    dependencyIds.length
      ? manager
          .GET('/mods', {
            params: {
              query: {
                ids: dependencyIds,
                page_size: Math.min(50, dependencyIds.length),
                include: ['resources'],
              },
            },
          })
          .then(unwrap)
      : null,
  ]);
  // The initial filter list is deliberately bounded. Search additional tags
  // through the scoped picker and retain selected tags outside that first page.
  const found = tags?.items ?? [];
  const missing = [...new Set([...query.tags, ...query.excludedTags])].filter(
    (id) => !found.some((tag) => tag.id === id),
  );
  const selected =
    missing.length && query.game
      ? unwrap(
          await manager.GET('/tags', {
            params: {
              query: { game_id: query.game, ids: missing, page_size: 50, include: ['group'] },
            },
          }),
        ).items
      : [];
  return {
    game: game ? toCard(game, 'game') : null,
    tags: [...found, ...selected],
    genres: genres?.items ?? [],
    feed,
    dependencyOptions:
      dependencies?.items.map(({ id, name, resources }) => ({
        id,
        name,
        logo:
          resources?.find((resource) => resource.type === 'logo' && resource.owner_id === id)
            ?.url || fallbackImage,
      })) ?? [],
  };
}
