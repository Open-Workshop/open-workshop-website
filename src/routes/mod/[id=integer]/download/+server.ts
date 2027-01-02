import { translate } from '#lib/i18n/messages.ts';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const GET: RequestHandler = async (event) => {
  // Issuing a URL records a download. Stop before contacting Access or Manager.
  if (event.locals.crawler.indexPublic || event.locals.crawler.ai)
    return new Response(null, { status: 403, headers: { 'cache-control': 'private, no-store' } });
  try {
    const mod_id = Number(event.params.id);
    const build_id = Number(event.url.searchParams.get('build'));
    if (!Number.isSafeInteger(build_id) || build_id < 1) error(400);
    const { manager, access } = requestClients(event);
    const permission = unwrap(
      await access.POST('/mod/{mod_id}', { params: { path: { mod_id } }, body: {} }),
    ).download;
    if (!permission.value) error(403, permission.reason);
    const response = await manager.POST('/mods/{mod_id}/download-url', {
      params: { path: { mod_id }, query: { build_id } },
    });
    if (response.response.status === 404) redirect(303, '/mod/' + mod_id + '?build=' + build_id);
    const result = unwrap(response);
    const destination = new URL(result.download_url);
    if (destination.protocol !== 'https:' && destination.protocol !== 'http:')
      error(502, translate(event.locals.language, 'Некорректная ссылка на скачивание'));
    redirect(302, destination.href, { external: true });
  } catch (cause) {
    failUpstream(cause);
  }
};
