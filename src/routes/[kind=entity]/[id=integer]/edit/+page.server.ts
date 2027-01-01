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
    async function allGroups(game_id: number) {
      const items = [];
      for (let page = 0; ; page++) {
        const response = unwrap(
          await manager.GET('/tag-groups', { params: { query: { game_id, page_size: 50, page } } }),
        );
        items.push(...response.items);
        if (!response.pagination.has_next) return items;
      }
    }
    async function allModerators(game_id: number) {
      const items = [];
      for (let page = 0; ; page++) {
        const result = await manager.GET('/games/{game_id}/mod-moderators', {
          params: { path: { game_id }, query: { page_size: 50, page } },
        });
        if (result.response.status === 401 || result.response.status === 403) return null;
        const response = unwrap(result);
        items.push(...response.items);
        if (!response.pagination.has_next) return items;
      }
    }
    const [groups, moderators, rightsSets] = await Promise.all([
      kind === 'game' && 'tags' in entity.permissions.edit && entity.permissions.edit.tags.value
        ? allGroups(id)
        : [],
      kind === 'game' && entity.permissions.edit.authors.value
        ? allModerators(id)
        : null,
      kind === 'game' && entity.permissions.edit.authors.value
        ? manager.GET('/rights-sets').then((result) => (result.response.ok ? result.data : null))
        : null,
    ]);
    return {
      ...entity,
      groups,
      canManageModerators: moderators !== null,
      moderators: moderators ?? [],
      rightsSets: moderators ? rightsSets?.items ?? [] : [],
    };
  } catch (cause) {
    failUpstream(cause);
  }
};
