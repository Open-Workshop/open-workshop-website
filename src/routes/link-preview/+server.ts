import type { RequestHandler } from './$types';
import { config } from '#lib/server/config.server.ts';
import {
  coverUrl,
  previewHtml,
  previewTarget,
  previewUrl,
  publicPreview,
} from '#lib/server/link-preview.server.ts';

export const GET: RequestHandler = async ({ request, locals, url }) => {
  // Only Nginx sets this header, in an internal location after matching a page.
  const target = previewTarget(request.headers.get('x-ow-preview-path') ?? '');
  if (!target) return new Response(null, { status: 404 });
  const settings = config();
  const info = await publicPreview(target, settings, locals.language);
  if (!info) return new Response(null, { status: 404 });
  return new Response(
    previewHtml(
      info,
      previewUrl(settings.origin, target, url.searchParams),
      coverUrl(settings.origin, target),
    ),
    {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'private, no-store',
        'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        vary: 'User-Agent',
      },
    },
  );
};
