import type { PageServerLoad } from './$types';
import { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
import { parseCatalog } from '#lib/catalog/query.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const [catalog, filters] = await Promise.all([
      fetchCatalog(event),
      fetchCatalogFilters(event, parseCatalog(event.url.searchParams)),
    ]);
    return { ...catalog, ...filters };
  } catch (cause) {
    failUpstream(cause);
  }
};
