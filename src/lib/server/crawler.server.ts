import type { CatalogKind, Entity } from '#lib/api/types.ts';

// Set by the trusted reverse proxy on every request. Never derive these flags
// from User-Agent, cookies, or query parameters. These flags grant no API rights.
export function crawlerPolicy(headers: Headers) {
  const status = headers.get('x-crawler-status');
  const engine = headers.get('x-crawler-engine');
  const claimed = engine !== null && engine !== 'none' && /^[a-z0-9_-]{1,40}$/.test(engine);
  return {
    // A broken proxy pair must never fall back to a normal page.
    social: status === 'social',
    ai: status === 'ai',
    indexPublic: claimed && (status === 'verified' || status === 'pending'),
    // A malformed pair is ineligible for analytics and gets normal visitor checks.
    measure:
      (status === null && engine === null) || (status === 'not_claimed' && engine === 'none'),
  };
}

const publicRoutes = new Set([
  '/',
  '/[kind=entity]/[id=integer]',
  '/user/[id=integer]',
  '/user/[id=integer]/[collection=collection]',
  '/user/[id=integer]/rating/history',
  '/about',
  '/apis',
  '/legal/[document]',
  '/robots.txt',
  '/link-cover.jpg',
  '/sitemap.xml',
  '/sitemaps/mods-[shard].xml',
]);

// Check the resolved route as well as the method. Data requests and API calls
// (including streaming translations) must never inherit anonymous HTML access.
export function aiPageAllowed(method: string, route: string | null, data: boolean) {
  return !data && (method === 'GET' || method === 'HEAD') && !!route && publicRoutes.has(route);
}

export function publishedForCrawling(kind: CatalogKind, entity: Entity) {
  if (kind === 'game') return 'condition' in entity && entity.condition === 0;
  if (!('public' in entity) || entity.public !== 0 || entity.adult !== false) return false;
  return kind !== 'mod' || ('condition' in entity && entity.condition === 'published');
}
