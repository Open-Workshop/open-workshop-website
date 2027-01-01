import type { RequestHandler } from './$types';
import { sitemapPart } from '#lib/server/sitemap.server.ts';
export const GET: RequestHandler = (event) =>
  sitemapPart(/^\d+$/.test(event.params.shard) ? Number(event.params.shard) : -1);
