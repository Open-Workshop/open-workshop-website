import { translate } from '#lib/i18n/messages.ts';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const GET: RequestHandler = async (event) => {
  try {
    const mod_id = Number(event.params.id);
    const { manager, access } = requestClients(event);
    const permission = unwrap(
      await access.POST('/mod/{mod_id}', { params: { path: { mod_id } }, body: {} }),
    ).download;
    if (!permission.value) error(403, permission.reason);
    const result = unwrap(
      await manager.POST('/mods/{mod_id}/download-url', { params: { path: { mod_id } } }),
    );
    const destination = new URL(result.download_url);
    if (destination.protocol !== 'https:' && destination.protocol !== 'http:')
      error(502, translate(event.locals.language, 'Некорректная ссылка на скачивание'));
    redirect(302, destination.href, { external: true });
  } catch (cause) {
    failUpstream(cause);
  }
};
