import { indexCatalog } from './translation.server';
import { canShowAdult } from '#lib/age.ts';
import { listGenres } from './genres.server.ts';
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

export function toCard(
  entity: Entity,
  kind: CatalogKind,
  event: RequestEvent,
  resources: Resource[] = [],
): CatalogCard {
  const logo = [...(entity.resources ?? []), ...resources].find(
    (resource) => resource.type === 'logo' && resource.owner_id === entity.id,
  );
  const mod = kind === 'mod' ? (entity as M['ModRead']) : null;
  const game = kind === 'game' ? (entity as Game) : null;
  const common = entity as M['ModRead'] | M['ModpackRead'];
  const adult = !game && common.adult === true;
  const hidePreview =
    adult &&
    (event.locals.crawler.ai ||
      !canShowAdult(event.locals.crawler.indexPublic, common.public, event.cookies));
  const shortDescription = hidePreview ? '' : (entity.short_description ?? '');
  return {
    adult,
    id: entity.id,
    versionId: mod?.version_id ?? undefined,
    buildId: mod?.build_id ?? undefined,
    kind,
    name: entity.name,
    shortDescription,
    shortHtml: renderDescription(shortDescription, true),
    logo: hidePreview ? fallbackImage : logo?.url || fallbackImage,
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
  if (event.locals.crawler.ai) {
    params.showNotPublic = false;
    params.adult = 0;
  }
  const { manager } = requestClients(event);
  const pendingAdult =
    params.kind !== 'game' &&
    params.adult !== 0 &&
    !canShowAdult(event.locals.crawler.indexPublic && !params.showNotPublic, 0, event.cookies)
      ? params.adult
      : null;
  if (pendingAdult !== null) {
    params.adult = 0;
    params.page = 0;
  }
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
            relation_build_id: params.relation?.build,
            relation_kind: params.relation?.kind,
            independent: params.independent || undefined,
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
            include: ['short_description', 'resources'],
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
  const items = result.items.map((entity) => toCard(entity, params.kind, event, resources));
  await indexCatalog(event, items);
  return {
    items,
    pagination: result.pagination,
    query: params,
    pendingAdult,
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
  const [game, genres, feed, dependencies] = await Promise.all([
    query.game && query.kind !== 'game'
      ? manager
          .GET('/games/{game_id}', {
            params: { path: { game_id: query.game }, query: { include: ['resources', 'tags'] } },
          })
          .then(unwrap)
      : null,
    query.kind === 'game' ? listGenres(event) : [],
    query.kind === 'mod'
      ? manager
          .GET('/mods/feed', {
            params: {
              query: {
                game: query.game,
                author_id: query.author,
                show_not_public: !event.locals.crawler.ai && query.showNotPublic,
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
  return {
    game: game ? toCard(game, 'game', event) : null,
    tags: game?.tags ?? [],
    genres,
    feed,
    dependencyOptions: dependencies?.items.map((mod) => modOption(mod, event)) ?? [],
  };
}

export function modOption(
  { id, name, resources, adult, public: visibility }: M['ModRead'],
  event: RequestEvent,
) {
  return {
    id,
    name,
    adult,
    logo:
      adult &&
      (event.locals.crawler.ai ||
        !canShowAdult(event.locals.crawler.indexPublic, visibility, event.cookies))
        ? fallbackImage
        : resources?.find((resource) => resource.type === 'logo' && resource.owner_id === id)
            ?.url || fallbackImage,
  };
}
