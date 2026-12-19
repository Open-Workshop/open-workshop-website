import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fetchCatalog } from '#lib/server/catalog.server.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const GET: RequestHandler = async (event) => {
  try {
    return json(await fetchCatalog(event), { headers: { 'cache-control': 'private, no-store' } });
  } catch (cause) {
    failUpstream(cause);
  }
};
