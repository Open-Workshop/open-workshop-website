import { requestedFile } from '#lib/builds/selection.ts';
import { shortText } from '#lib/description-codec.js';
import type { CatalogKind, Entity } from '#lib/api/types.ts';
import { translate } from '#lib/i18n/messages.ts';
import type { Language } from '#lib/i18n/locale.ts';

type Target = { kind: CatalogKind; id: number } | { kind: 'home'; id: 0 };

export function previewTarget(path: string): Target | null {
  if (path === '/') return { kind: 'home', id: 0 };
  const match = /^\/(mod|modpack|game)\/([1-9]\d{0,9})\/?$/.exec(path);
  return match && Number(match[2]) <= 2147483647
    ? { kind: match[1] as CatalogKind, id: Number(match[2]) }
    : null;
}

export function previewUrl(origin: string, target: Target, params: URLSearchParams) {
  const url = new URL(target.kind === 'home' ? '/' : '/' + target.kind + '/' + target.id, origin);
  const choice = requestedFile(params);
  if (target.kind === 'mod' && choice?.version && choice.build) {
    url.searchParams.set('version', String(choice.version));
    url.searchParams.set('build', String(choice.build));
  }
  return url.href;
}

export function coverUrl(origin: string, target: Target) {
  const url = new URL('/link-cover.jpg', origin);
  if (target.kind !== 'home') url.searchParams.set('page', '/' + target.kind + '/' + target.id);
  return url.href;
}

// Social user agents are untrusted. Fetch a minimal, anonymous representation
// even if the original request carried a session, an age cookie or a share token.
export async function publicPreview(
  target: Target,
  settings: { managerInternal: string; storage: string; requestTimeoutMs: number },
  language: Language,
  get = fetch,
) {
  if (target.kind === 'home')
    return {
      title: translate(language, 'Open Workshop — каталог модов'),
      description: translate(language, 'Каталог игр, модов и модпаков Open Workshop.'),
      logo: null,
    };
  const collection = target.kind + 's';
  const path = '/' + collection + '/' + target.id;
  const query = target.kind === 'modpack' ? '' : '?include=short_description&include=resources';
  const response = await get(settings.managerInternal + path + query, {
    headers: { accept: 'application/json', 'x-tag-language': language },
    redirect: 'error',
    signal: AbortSignal.timeout(Math.min(settings.requestTimeoutMs, 4000)),
  });
  if (!response.ok) return null;
  const entity: Entity = await response.json();
  if (entity.id !== target.id || !entity.name) return null;
  if (target.kind === 'game') {
    if (!('condition' in entity) || entity.condition !== 0) return null;
  } else {
    if (!('public' in entity) || entity.public !== 0 || entity.adult !== false) return null;
    if (target.kind === 'mod' && (!('condition' in entity) || entity.condition !== 'published'))
      return null;
  }
  const resource = entity.resources?.find(
    (r) => r.type === 'logo' && r.owner_type === collection && r.owner_id === target.id,
  );
  // Never proxy author URLs, alternate origins, arbitrary resource IDs or redirects.
  const prefix = settings.storage + '/download/resource' + path + '/';
  const url = resource?.url ?? '';
  const logo =
    url.startsWith(prefix) &&
    /^(?:[0-9]+|header|logo)\.(?:webp|png|jpe?g)$/.test(url.slice(prefix.length))
      ? url
      : null;
  return {
    title: entity.name,
    description: shortText(entity.short_description || '').slice(0, 240),
    logo,
  };
}

function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function previewHtml(
  info: { title: string; description: string },
  page: string,
  image: string,
) {
  const title = escape(info.title);
  const description = escape(info.description || 'Open Workshop');
  return `<!doctype html><html><head><meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:site_name" content="Open Workshop">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${escape(page)}">
<meta property="og:image" content="${escape(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="${title}">
<meta name="twitter:card" content="summary_large_image">
</head><body></body></html>`;
}

// Called before route resolution, including session loading and translation.
export async function socialResponse(
  url: URL,
  method: string,
  settings: Parameters<typeof publicPreview>[1] & { origin: string },
  language: Language,
  get = fetch,
) {
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, no-store',
    'content-language': language,
    'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    vary: 'User-Agent, Accept-Language',
  };
  if (method !== 'GET' && method !== 'HEAD') return new Response(null, { status: 403, headers });
  const target = previewTarget(url.pathname);
  if (!target) return new Response(null, { status: 403, headers });
  const info = await publicPreview(target, settings, language, get);
  if (!info) return new Response(null, { status: 404, headers });
  return new Response(
    method === 'HEAD'
      ? null
      : previewHtml(
          info,
          previewUrl(settings.origin, target, url.searchParams),
          coverUrl(settings.origin, target),
        ),
    { headers },
  );
}
