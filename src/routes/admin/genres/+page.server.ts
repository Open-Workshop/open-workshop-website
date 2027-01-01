import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { translate } from '#lib/i18n/messages.ts';
import { listGenres } from '#lib/server/genres.server.ts';
import { failUpstream } from '#lib/server/upstream.server.ts';

export const load: PageServerLoad = async (event) => {
  const { genreRights } = await event.locals.getSession();
  if (!genreRights.add && !genreRights.edit && !genreRights.delete)
    error(403, translate(event.locals.language, 'Доступ запрещён'));
  try {
    return { genres: await listGenres(event), genreRights };
  } catch (cause) {
    failUpstream(cause);
  }
};
