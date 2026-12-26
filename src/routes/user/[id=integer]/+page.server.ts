import type { PageServerLoad } from './$types';
import { loadProfile } from '#lib/server/profile.server.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';
import { toCard } from '#lib/server/catalog.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const id = Number(event.params.id);
    const { manager } = requestClients(event);
    const [profile, mods, packs] = await Promise.all([
      loadProfile(event, id),
      manager
        .GET('/mods', {
          params: {
            query: {
              author_id: id,
              sort: '-created_at',
              page_size: 4,
              include: ['resources', 'short_description'],
            },
          },
        })
        .then(unwrap),
      manager
        .GET('/modpacks', {
          params: {
            query: {
              author_id: id,
              sort: '-created_at',
              page_size: 4,
              include: ['resources', 'short_description'],
            },
          },
        })
        .then(unwrap),
    ]);
    return {
      ...profile,
      // The profile's stored author_mods can drift. Use the same public list as the cards.
      modsTotal: mods.pagination.total,
      mods: mods.items.map((item) => toCard(item, 'mod')),
      modpacks: packs.items.map((item) => toCard(item, 'modpack')),
    };
  } catch (cause) {
    failUpstream(cause);
  }
};
