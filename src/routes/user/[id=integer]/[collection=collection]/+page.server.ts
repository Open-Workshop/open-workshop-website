import type { PageServerLoad } from './$types';
import { loadProfile } from '#lib/server/profile.server.ts';
import { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
import { parseCatalog } from '#lib/catalog/query.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const author = Number(event.params.id),
      kind = event.params.collection === 'mods' ? 'mod' : 'modpack';
    const [catalog, filters, profile] = await Promise.all([
      fetchCatalog(event, author, kind),
      fetchCatalogFilters(event, parseCatalog(event.url.searchParams, author, kind)),
      loadProfile(event, author),
    ]);
    return { ...catalog, ...filters, profile: profile.profile.general };
  } catch (cause) {
    failUpstream(cause);
  }
};
