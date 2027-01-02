import { publishedForCrawling } from './crawler.server.ts';
import { indexedDescription } from './translation.server';
import { canShowAdult } from '#lib/age.ts';
import { error } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import type { CatalogKind, Entity, Mod, Modpack, Resource, CatalogCard } from '#lib/api/types.ts';
import { requestClients, unwrap } from './upstream.server';
import { toCard } from './catalog.server';
import { renderDescription } from './description.server';

import { RELATION_PREVIEW } from '#lib/catalog/query.ts';
import { rulesOf, type Choice } from '#lib/builds/files.ts';
import { requestedFile } from '#lib/builds/selection.ts';
export async function modCards(event: RequestEvent, ids: number[]): Promise<CatalogCard[]> {
  const { manager } = requestClients(event);
  const cards: CatalogCard[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const data = unwrap(
      await manager.GET('/mods', {
        params: {
          query: {
            ids: batch,
            page_size: 50,
            adult: -1,
            show_not_public: !event.locals.crawler.ai,
            include: ['resources', 'short_description'],
          },
        },
      }),
    );
    cards.push(...data.items.map((mod) => toCard(mod, 'mod', event)));
  }
  const positions = new Map(ids.map((id, index) => [id, index]));
  return cards.sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0));
}

async function readEntity(event: RequestEvent, kind: CatalogKind, id: number) {
  const { manager, access } = requestClients(event);
  const permissions =
    kind === 'mod'
      ? unwrap(await access.POST('/mod/{mod_id}', { params: { path: { mod_id: id } }, body: {} }))
      : kind === 'modpack'
        ? unwrap(
            await access.POST('/modpack/{modpack_id}', {
              params: { path: { modpack_id: id } },
              body: {},
            }),
          )
        : unwrap(await access.POST('/game/{game_id}', { params: { path: { game_id: id } } }));
  if ('info' in permissions && !permissions.info.value) error(403, permissions.info.reason);
  let entity: Entity;
  if (kind === 'mod')
    entity = unwrap(
      await manager.GET('/mods/{mod_id}', {
        params: {
          path: { mod_id: id },
          query: {
            relation_limit: RELATION_PREVIEW,
            include: [
              'short_description',
              'description',
              'dates',
              'game',
              'tags',
              'authors',
              'resources',
              'builds',
            ],
          },
        },
      }),
    );
  else if (kind === 'modpack')
    entity = unwrap(
      await manager.GET('/modpacks/{modpack_id}', { params: { path: { modpack_id: id } } }),
    );
  else
    entity = unwrap(
      await manager.GET('/games/{game_id}', {
        params: {
          path: { game_id: id },
          query: {
            include: [
              'short_description',
              'description',
              'dates',
              'statistics',
              'genres',
              'tags',
              'resources',
              'authors',
            ],
          },
        },
      }),
    );
  return { entity, permissions };
}

// Stop here before fetching related data or serializing any adult material into the page.
export async function loadEntityPage(event: RequestEvent, kind: CatalogKind, id: number) {
  const source = await readEntity(event, kind, id);
  if (event.locals.crawler.ai && !publishedForCrawling(kind, source.entity)) error(404);
  if (
    'adult' in source.entity &&
    source.entity.adult &&
    !canShowAdult(event.locals.crawler.indexPublic, source.entity.public, event.cookies)
  )
    return { ageRequired: true as const };
  if (
    event.locals.crawler.indexPublic &&
    (!('public' in source.entity) || source.entity.public === 0)
  ) {
    // Both fields are in the indexed HTML. The short one supplies the search snippet.
    const fields = ['description', 'short_description'] as const;
    await Promise.all(
      fields.map(async (field) => {
        const result = await indexedDescription(event, kind, id, field, source.entity[field] ?? '');
        if (result) source.entity[field] = result;
      }),
    );
  }
  return { ageRequired: false as const, ...(await loadEntity(event, kind, id, source)) };
}

async function selectRelease(
  event: RequestEvent,
  mod: Mod,
  requested: NonNullable<ReturnType<typeof requestedFile>>,
): Promise<Choice[]> {
  const latest = mod.builds ?? [];
  let version_id = requested.version;
  // A build-only link from a modpack can point to an older release.
  const { manager } = requestClients(event);
  if (
    version_id === undefined &&
    requested.build &&
    !latest.some((b) => b.id === requested.build)
  ) {
    const build = await manager.GET('/mods/{mod_id}/builds/{build_id}', {
      params: {
        path: { mod_id: mod.id, build_id: requested.build },
        query: { relation_limit: RELATION_PREVIEW },
      },
    });
    if (build.response.status === 404) return [];
    version_id = unwrap(build).version_id;
  }
  if (version_id === undefined || version_id === latest[0]?.version_id) return latest;
  const result = await manager.GET('/mods/{mod_id}/versions/{version_id}', {
    params: { path: { mod_id: mod.id, version_id }, query: { relation_limit: RELATION_PREVIEW } },
  });
  if (result.response.status === 404) return [];
  const release = unwrap(result);
  return release.builds.map((b) => ({ ...b, version_name: release.name }));
}

export async function loadEntity(
  event: RequestEvent,
  kind: CatalogKind,
  id: number,
  source?: Awaited<ReturnType<typeof readEntity>>,
) {
  const { manager, access } = requestClients(event);
  const { entity, permissions } = source ?? (await readEntity(event, kind, id));
  const mod = kind === 'mod' ? (entity as Mod) : null;
  const pack = kind === 'modpack' ? (entity as Modpack) : null;
  const common = entity as Mod | Modpack;
  const requested = mod ? requestedFile(event.url.searchParams) : undefined;
  const files = mod && requested ? await selectRelease(event, mod, requested) : [];
  const file = requested?.build ? files.find((b) => b.id === requested.build) : files[0];
  const unavailable = !file && (requested === null || !!requested?.version || !!requested?.build);
  const authorship = Object.entries(entity.authors ?? {});
  const [resourceList, authors, dependencies, conflicts, plugins, packMods, game] =
    await Promise.all([
      entity.resources === undefined || entity.resources === null
        ? manager
            .GET('/resources', {
              params: {
                query: {
                  owner_type: kind === 'game' ? 'games' : kind === 'modpack' ? 'modpacks' : 'mods',
                  owner_id: id,
                  page_size: 50,
                },
              },
            })
            .then(unwrap)
        : null,
      Promise.all(
        authorship.map(async ([key, author]) => {
          const id = Number(key);
          const response = await manager
            .GET('/profiles/{user_id}', {
              params: { path: { user_id: id }, query: { include: ['general'] } },
            })
            .catch(() => null);
          return {
            id,
            owner: Boolean(author.owner),
            profile: response?.data?.general ?? undefined,
          };
        }),
      ),
      modCards(event, [
        ...new Set(
          rulesOf(file)
            .filter((r) => r.kind === 'required' || r.kind === 'optional')
            .map((r) => r.target_mod_id),
        ),
      ]),
      modCards(event, [
        ...new Set(
          rulesOf(file)
            .filter((r) => r.kind === 'conflict' || r.kind === 'unstable')
            .map((r) => r.target_mod_id),
        ),
      ]),
      mod
        ? manager
            .GET('/mods', {
              params: {
                query: {
                  dependencies: [String(id)],
                  page_size: RELATION_PREVIEW,
                  sort: '-downloads',
                  include: ['resources', 'short_description'],
                },
              },
            })
            .then(unwrap)
        : null,
      pack
        ? manager
            .GET('/modpacks/{modpack_id}/mods', { params: { path: { modpack_id: id } } })
            .then(unwrap)
        : null,
      kind !== 'game' && common.game_id && !common.game
        ? manager
            .GET('/games/{game_id}', {
              params: { path: { game_id: common.game_id }, query: { include: ['resources'] } },
            })
            .then(unwrap)
        : null,
    ]);
  const resources = (
    entity.resources ??
    resourceList?.items.filter((r): r is Resource => typeof r !== 'string') ??
    []
  ).sort((a, b) => a.sort_order - b.sort_order);
  const session = await event.locals.getSession();
  const vote = session.id
    ? unwrap(
        await access.POST('/profile/{profile_id}', {
          params: { path: { profile_id: session.id } },
        }),
      ).vote_for_reputation.value
    : false;
  const modRights = mod ? (permissions as import('#lib/api/types.ts').A['ModResponse']) : null;
  return {
    entity,
    kind,
    permissions,
    canDownload: !event.locals.crawler.ai && (modRights?.download.value ?? false),
    canViewSizes: modRights?.sizes.value ?? false,
    file,
    files,
    unavailable,
    canVote: vote,
    description: renderDescription(entity.description),
    shortHtml: renderDescription(entity.short_description, true),
    resources,
    authors,
    dependencies,
    conflicts,
    plugins: plugins?.items.map((item) => toCard(item, 'mod', event)) ?? [],
    pluginsTotal: plugins?.pagination.total ?? 0,
    packMods: (await modCards(event, packMods?.items.map((item) => item.mod_id) ?? [])).map(
      (card) => {
        const pin = packMods?.items.find((i) => i.mod_id === card.id);
        return { ...card, sizeDirect: pin?.size_direct ?? card.sizeDirect };
      },
    ),
    installSeparately: packMods?.install_separately ?? {},
    packRevision: packMods?.revision ?? 0,
    packEntries: packMods?.items ?? [],
    game: common.game ?? game,
    card: toCard(entity, kind, event, resources),
  };
}
