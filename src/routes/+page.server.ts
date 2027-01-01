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
    const catalogMode =
      event.cookies.get('ow_catalog_mode') === 'table' ? ('table' as const) : ('grid' as const);
    return { ...catalog, ...filters, catalogMode };
  } catch (cause) {
    failUpstream(cause);
  }
};
