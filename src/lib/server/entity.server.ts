import { error } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import type {
  CatalogKind,
  Entity,
  Mod,
  Modpack,
  Resource,
  ProfileGeneral,
  CatalogCard,
} from '#lib/api/types.ts';
import { fallbackAvatar } from '#lib/config.ts';
import { publicConfig } from './config.server';
import { requestClients, unwrap } from './upstream.server';
import { toCard } from './catalog.server';
import { renderDescription } from './description.server';

export async function modCards(event: RequestEvent, ids: number[]): Promise<CatalogCard[]> {
  const { manager } = requestClients(event);
  const cards: CatalogCard[] = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    const data = unwrap(
      await manager.GET('/mods', {
        params: {
          query: { ids: batch, page_size: 50, include: ['resources', 'short_description'] },
        },
      }),
    );
    cards.push(...data.items.map((mod) => toCard(mod, 'mod')));
  }
  const positions = new Map(ids.map((id, index) => [id, index]));
  return cards.sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0));
}

export async function loadEntity(event: RequestEvent, kind: CatalogKind, id: number) {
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
            include: [
              'short_description',
              'description',
              'dates',
              'game',
              'tags',
              'authors',
              'resources',
              'dependencies',
              'conflicts',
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
  const mod = kind === 'mod' ? (entity as Mod) : null;
  const pack = kind === 'modpack' ? (entity as Modpack) : null;
  const common = entity as Mod | Modpack;
  const authorIds = Object.keys(entity.authors ?? {})
    .map(Number)
    .filter(Number.isSafeInteger);
  const [resourceList, authorResults, dependencies, conflicts, plugins, packMods, game] =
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
        authorIds.map((user_id) =>
          manager.GET('/profiles/{user_id}', {
            params: { path: { user_id }, query: { include: ['general'] } },
          }),
        ),
      ),
      modCards(event, mod?.dependencies?.items.map((dep) => dep.mod_id) ?? []),
      modCards(event, mod?.conflicts?.items ?? []),
      mod
        ? manager
            .GET('/mods', {
              params: {
                query: {
                  dependencies: [String(id)],
                  page_size: 15,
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
  const authors = authorResults.flatMap((response) => {
    const general = response.data?.general;
    if (!general) return [];
    return [
      {
        ...general,
        avatar_url: !general.avatar_url
          ? fallbackAvatar
          : general.avatar_url.startsWith('local')
            ? publicConfig().manager + '/profiles/' + general.id + '/avatar'
            : general.avatar_url,
      },
    ];
  });
  const session = await event.locals.getSession();
  const vote = session.id
    ? unwrap(
        await access.POST('/profile/{profile_id}', {
          params: { path: { profile_id: session.id } },
        }),
      ).vote_for_reputation.value
    : false;
  const canDownload =
    kind === 'mod' && (permissions as import('#lib/api/types.ts').A['ModResponse']).download.value;
  return {
    entity,
    kind,
    permissions,
    canDownload,
    canVote: vote,
    description: renderDescription(entity.description),
    shortHtml: renderDescription(entity.short_description, true),
    resources,
    authors,
    dependencies,
    conflicts,
    plugins: plugins?.items.map((item) => toCard(item, 'mod')) ?? [],
    pluginsTotal: plugins?.pagination.total ?? 0,
    packMods: await modCards(event, packMods?.items.map((item) => item.mod_id) ?? []),
    packEntries: packMods?.items ?? [],
    game: common.game ?? game,
    card: toCard(entity, kind, resources),
  };
}
