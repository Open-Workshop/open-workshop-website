import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const GET: RequestHandler = async (event) => {
  try {
    const result = await fetchCatalog(event);
    const filters =
      event.url.searchParams.get('filters') === '1'
        ? await fetchCatalogFilters(event, result.query)
        : {};
    return json({ ...result, ...filters }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (cause) {
    failUpstream(cause);
  }
};
