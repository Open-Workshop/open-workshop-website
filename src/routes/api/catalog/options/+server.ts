import { translate } from '#lib/i18n/messages.ts';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { positiveId } from '#lib/catalog/query.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';
import { fallbackImage } from '#lib/config.ts';

export const GET: RequestHandler = async (event) => {
  const params = event.url.searchParams;
  const kind = params.get('kind');
  const game_id = positiveId(params.get('game'));
  const name = params.get('name')?.trim().slice(0, 128);
  const requestedPage = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 0 ? requestedPage : 0;
  if (kind !== 'tag' && kind !== 'mod')
    error(400, translate(event.locals.language, 'Неизвестный тип поиска'));
  if (kind === 'tag' && !game_id) error(400, translate(event.locals.language, 'Выберите игру'));
  const { manager } = requestClients(event);
  try {
    const query = { game_id, name: name || undefined, page_size: 50, page };
    if (kind === 'tag') {
      const result = unwrap(
        await manager.GET('/tags', { params: { query: { ...query, include: ['group'] } } }),
      );
      return json(
        { items: result.items, hasNext: result.pagination.has_next },
        { headers: { 'cache-control': 'private, no-store' } },
      );
    }
    const result = unwrap(
      await manager.GET('/mods', {
        params: {
          query: { ...query, page: 0, page_size: 10, sort: '-downloads', include: ['resources'] },
        },
      }),
    );
    return json(
      {
        items: result.items.map(({ id, name, resources }) => ({
          id,
          name,
          logo:
            resources?.find((resource) => resource.type === 'logo' && resource.owner_id === id)
              ?.url || fallbackImage,
        })),
        hasNext: false,
      },
      { headers: { 'cache-control': 'private, no-store' } },
    );
  } catch (cause) {
    failUpstream(cause);
  }
};
