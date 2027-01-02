import { publicConfig } from '#lib/server/config.server.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
  event.setHeaders({ 'cache-control': 'private, no-store' });
  const config = publicConfig();
  if (!event.locals.crawler.measure) config.analyticsSiteId = 'disabled';
  return {
    config,
    indexPublic: event.locals.crawler.indexPublic,
    readOnlyCrawler: event.locals.crawler.ai || event.locals.crawler.indexPublic,
    session: await event.locals.getSession(),
    language: event.locals.language,
    languageConfirmed: event.locals.languageConfirmed,
  };
};
