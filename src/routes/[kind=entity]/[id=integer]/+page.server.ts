import type { PageServerLoad } from './$types';
import { loadEntityPage } from '#lib/server/entity.server.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    return await loadEntityPage(
      event,
      event.params.kind as 'mod' | 'modpack' | 'game',
      Number(event.params.id),
    );
  } catch (cause) {
    failUpstream(cause);
  }
};
