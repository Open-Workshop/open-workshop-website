import type { RequestEvent } from '@sveltejs/kit';
import type { M } from '#lib/api/types.ts';
import { requestClients, unwrap } from './upstream.server.ts';

export async function listGenres(event: RequestEvent): Promise<M['GenreRead'][]> {
  const { manager } = requestClients(event);
  const items: M['GenreRead'][] = [];
  for (let page = 0; ; page++) {
    const result = unwrap(
      await manager.GET('/genres', { params: { query: { page, page_size: 50 } } }),
    );
    items.push(...result.items);
    if (!result.pagination.has_next) return items;
  }
}
