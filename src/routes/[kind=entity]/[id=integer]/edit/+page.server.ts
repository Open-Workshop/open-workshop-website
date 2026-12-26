import { translate } from '#lib/i18n/messages.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { loadEntity } from '#lib/server/entity.server.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const kind = event.params.kind as 'mod' | 'modpack' | 'game';
    const id = Number(event.params.id);
    const entity = await loadEntity(event, kind, id);
    if (!Object.values(entity.permissions.edit).some((right) => right.value))
      error(403, translate(event.locals.language, 'Недостаточно прав для редактирования'));
    const { manager } = requestClients(event);
    const gameId = kind === 'game' ? id : entity.game?.id;
    const [groups, moderators, rightsSets] = await Promise.all([
      gameId
        ? manager
            .GET('/tag-groups', { params: { query: { game_id: gameId, page_size: 50 } } })
            .then(unwrap)
        : null,
      kind === 'game' && entity.permissions.edit.authors.value
        ? manager
            .GET('/games/{game_id}/mod-moderators', {
              params: { path: { game_id: id }, query: { page_size: 50 } },
            })
            .then(unwrap)
        : null,
      kind === 'game' && entity.permissions.edit.authors.value
        ? manager.GET('/rights-sets').then((result) => (result.response.ok ? result.data : null))
        : null,
    ]);
    return {
      ...entity,
      groups: groups?.items ?? [],
      moderators: moderators?.items ?? [],
      rightsSets: rightsSets?.items ?? [],
    };
  } catch (cause) {
    failUpstream(cause);
  }
};
