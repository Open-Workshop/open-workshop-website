import { translate } from '#lib/i18n/messages.ts';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { positiveId } from '#lib/catalog/query.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';
import { modOption } from '#lib/server/catalog.server.ts';

export const GET: RequestHandler = async (event) => {
  const params = event.url.searchParams;
  const kind = params.get('kind');
  const game_id = positiveId(params.get('game'));
  const name = params.get('name')?.trim().slice(0, 128);
  if (kind !== 'mod') error(400, translate(event.locals.language, 'Неизвестный тип поиска'));
  const { manager } = requestClients(event);
  try {
    const result = unwrap(
      await manager.GET('/mods', {
        params: {
          query: {
            game_id,
            name: name || undefined,
            page: 0,
            page_size: 10,
            sort: '-downloads',
            include: ['resources'],
          },
        },
      }),
    );
    return json(
      {
        items: result.items.map((mod) => modOption(mod, event)),
      },
      { headers: { 'cache-control': 'private, no-store' } },
    );
  } catch (cause) {
    failUpstream(cause);
  }
};
