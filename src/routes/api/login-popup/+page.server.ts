import { translate } from '#lib/i18n/messages.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { config } from '#lib/server/config.server.ts';

export const load: PageServerLoad = (event) => {
  const provider = event.url.searchParams.get('provider');
  if (provider !== 'google' && provider !== 'yandex')
    error(400, translate(event.locals.language, 'Неизвестный сервис авторизации'));
  return {
    provider,
    authorizeUrl: config().manager + '/oauth/' + provider + '/authorize',
    askRussia: !event.cookies.get('fromRussia'),
  };
};
