import { translate } from '#lib/i18n/messages.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { positiveId } from '#lib/catalog/query.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  const kind = event.params.kind as 'mod' | 'game' | 'modpack';
  const session = await event.locals.getSession();
  const allowed =
    kind === 'game'
      ? session.canAddGame
      : kind === 'modpack'
        ? session.canAddModpack
        : session.canAddMod;
  if (!allowed) error(403, translate(event.locals.language, 'Недостаточно прав для создания'));
  const gameId = kind !== 'game' && positiveId(event.url.searchParams.get('game'));
  if (!gameId) return { kind, initialGame: null };
  try {
    const { id, name, resources } = unwrap(
      await requestClients(event).manager.GET('/games/{game_id}', {
        params: { path: { game_id: gameId }, query: { include: ['resources'] } },
      }),
    );
    return {
      kind,
      initialGame: {
        id,
        name,
        logo: resources?.find((r) => r.type === 'logo' && r.owner_id === id)?.url,
      },
    };
  } catch (cause) {
    failUpstream(cause);
  }
};
