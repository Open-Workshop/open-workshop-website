import type { PageServerLoad } from './$types';
import { loadProfile } from '#lib/server/profile.server.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const profile = await loadProfile(event, Number(event.params.id), { settings: true });
    const sets = profile.permission.edit.rights.value
      ? unwrap(
          await requestClients(event).manager.GET('/rights-sets', {
            params: { query: { page_size: 100 } },
          }),
        )
      : null;
    return { ...profile, rightsSets: sets?.items ?? [] };
  } catch (cause) {
    failUpstream(cause);
  }
};
