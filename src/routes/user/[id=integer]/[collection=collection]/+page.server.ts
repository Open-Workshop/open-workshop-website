import type { PageServerLoad } from './$types';
import { loadProfile } from '#lib/server/profile.server.ts';
import { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
import { parseCatalog } from '#lib/catalog/query.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const author = Number(event.params.id),
      kind = event.params.collection === 'mods' ? 'mod' : 'modpack';
    const selectingGame = event.url.searchParams.get('select_game') === '1';
    const catalogKind = selectingGame ? 'game' : kind;
    const [catalog, filters, profile] = await Promise.all([
      fetchCatalog(event, author, catalogKind),
      fetchCatalogFilters(event, parseCatalog(event.url.searchParams, author, catalogKind)),
      loadProfile(event, author),
    ]);
    const catalogMode =
      event.cookies.get('ow_catalog_mode') === 'table' ? ('table' as const) : ('grid' as const);
    return {
      ...catalog,
      ...filters,
      catalogMode,
      profile: profile.profile.general,
      collectionKind: kind,
      selectingGame,
    };
  } catch (cause) {
    failUpstream(cause);
  }
};
