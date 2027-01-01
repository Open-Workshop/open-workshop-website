import { translate } from '#lib/i18n/messages.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { loadProfile } from '#lib/server/profile.server.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  try {
    const user_id = Number(event.params.id);
    const profile = await loadProfile(event, user_id);
    if (!profile.mine && !profile.permission.edit.rights.value)
      error(403, translate(event.locals.language, 'История голосов недоступна'));
    const page = Math.max(0, Number(event.url.searchParams.get('page')) || 0);
    const history = unwrap(
      await requestClients(event).manager.GET('/profiles/{user_id}/rating/history', {
        params: { path: { user_id }, query: { page, page_size: 30 } },
      }),
    );
    return { ...profile, history };
  } catch (cause) {
    failUpstream(cause);
  }
};
