import { createHash } from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { ageConfirmed } from '#lib/age.ts';
import { renderDescription } from './description.server';
import type { CatalogCard, CatalogKind } from '#lib/api/types.ts';

export function requestTranslation(
  event: RequestEvent,
  kind: string,
  id: string,
  field: string,
  target: string,
  hash: string,
  timeout = 165000,
) {
  const crawler = event.locals.crawler.indexPublic;
  const token = crawler ? undefined : event.cookies.get('accessToken');
  const cookie = [
    token ? 'accessToken=' + encodeURIComponent(token) : '',
    !crawler && ageConfirmed(event.cookies) ? 'ow_age_confirmed=1' : '',
  ]
    .filter(Boolean)
    .join('; ');
  return fetch([process.env.OW_TRANSLATOR_URL, kind, id, field, target].join('/'), {
    method: 'POST',
    headers: { cookie, 'x-source-sha256': hash, 'x-public-index': crawler ? '1' : '0' },
    redirect: 'error',
    signal: AbortSignal.any([event.request.signal, AbortSignal.timeout(timeout)]),
  });
}

// Crawlers may only index public descriptions. Keep the original on timeout or refusal.
export async function indexedDescription(
  event: RequestEvent,
  kind: CatalogKind,
  id: number,
  field: string,
  source: string,
) {
  if (!event.locals.crawler.indexPublic || !process.env.OW_TRANSLATOR_URL || !source.trim()) return;
  try {
    const hash = createHash('sha256').update(source).digest('hex');
    const res = await requestTranslation(
      event,
      kind,
      String(id),
      field,
      event.locals.language,
      hash,
      12000,
    );
    if (!res.ok) return;
    const messages = (await res.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    if (!messages.at(-1)?.done) return;
    const text = messages.at(-1).replacement ?? messages.map((m) => m.delta ?? '').join('');
    if (text && text !== source) return text;
  } catch {
    return;
  }
}

export async function indexCatalog(event: RequestEvent, items: CatalogCard[]) {
  if (
    !event.locals.crawler.indexPublic ||
    event.cookies.get('ow_catalog_mode') !== 'table' ||
    event.url.pathname.startsWith('/api/')
  )
    return;
  await Promise.all(
    items.map(async (card) => {
      if (card.visibility) return;
      const text = await indexedDescription(
        event,
        card.kind,
        card.id,
        'short_description',
        card.shortDescription,
      );
      if (text) {
        card.shortDescription = text;
        card.shortHtml = renderDescription(text, true);
      }
    }),
  );
}
