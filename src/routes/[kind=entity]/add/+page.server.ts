import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  const kind = event.params.kind as 'mod' | 'game' | 'modpack';
  const session = await event.locals.getSession();
  const allowed =
    kind === 'game'
      ? session.canAddGame
      : kind === 'modpack'
        ? session.canAddModpack
        : session.canAddMod;
  if (!allowed) error(403, 'Недостаточно прав для создания');
  return { kind };
};
