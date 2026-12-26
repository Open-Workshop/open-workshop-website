import { publicConfig } from '#lib/server/config.server.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
  event.setHeaders({ 'cache-control': 'private, no-store' });
  return {
    config: publicConfig(),
    session: await event.locals.getSession(),
    language: event.locals.language,
    languageConfirmed: event.locals.languageConfirmed,
  };
};
