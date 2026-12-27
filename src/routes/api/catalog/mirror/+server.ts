import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { validMirrorKey } from '#lib/external-links.ts';
import { config } from '#lib/server/config.server.ts';
import { requestClients, unwrap, failUpstream } from '#lib/server/upstream.server.ts';

export const GET: RequestHandler = async (event) => {
  const params = event.url.searchParams;
  const key = validMirrorKey(params.get('source'), params.get('id'));
  if (!key) error(400);
  const { manager } = requestClients(event);
  try {
    const { items } = unwrap(
      await manager.GET('/mods', {
        params: {
          query: {
            sources: [key.source],
            source_ids: [key.id],
            include: ['resources'],
            page_size: 2,
          },
        },
      }),
    );
    const match = items.find(
      (m) =>
        m.source === key.source &&
        m.source_id === key.id &&
        m.public === 0 &&
        m.condition === 'published',
    );
    const logo =
      match &&
      !match.adult &&
      match.resources?.find((r) => r.type === 'logo' && r.owner_id === match.id);
    // Don't load an author's external image while asking whether to leave the site.
    const url = logo && URL.parse(logo.url);
    const thumbnail =
      url &&
      url.origin === new URL(config().storage).origin &&
      url.pathname.startsWith('/download/resource/')
        ? url.href
        : null;
    return json(
      {
        mod: match ? { id: match.id, adult: match.adult, name: match.name, logo: thumbnail } : null,
      },
      { headers: { 'cache-control': 'private, no-store' } },
    );
  } catch (cause) {
    failUpstream(cause);
  }
};
