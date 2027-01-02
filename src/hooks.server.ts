import { translate } from '#lib/i18n/messages.ts';
import { languageCookie, languageTag, selectLanguage } from '#lib/i18n/locale.ts';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { loadSession } from '#lib/server/session.server.ts';
import { socialResponse } from '#lib/server/link-preview.server.ts';
import { aiPageAllowed, crawlerPolicy } from '#lib/server/crawler.server.ts';
import { config } from '#lib/server/config.server.ts';
import { logs, metrics, SpanStatusCode } from '@opentelemetry/api';
import { requestTrace } from '#lib/server/request-trace.server.ts';

const requestDuration = metrics
  .getMeter('open-workshop-website')
  .createHistogram('ow.website.request.duration', { unit: 'ms' });
const logger = logs.getLogger('open-workshop-website');

export const handle: Handle = async ({ event, resolve }) => {
  const settings = config();
  const crawler = crawlerPolicy(event.request.headers);
  if (crawler.ai && !aiPageAllowed(event.request.method, event.route.id, event.isDataRequest))
    return new Response(null, { status: 403, headers: { 'cache-control': 'private, no-store' } });
  const { language, confirmed } = selectLanguage(
    crawler.social || crawler.ai ? undefined : event.cookies.get(languageCookie),
    event.request.headers.get('accept-language'),
  );
  event.locals.language = language;
  event.locals.languageConfirmed = confirmed;
  event.locals.crawler = crawler;
  const path = event.url.pathname;
  if (crawler.social) {
    if (event.isDataRequest || !['GET', 'HEAD'].includes(event.request.method))
      return new Response(null, { status: 403 });
    if (path === '/robots.txt' || path === '/link-cover.jpg') return resolve(event);
    return socialResponse(event.url, event.request.method, settings, language);
  }
  if (path === '/index' || path === '/index.html') redirect(308, '/' + event.url.search);
  if (path.endsWith('.html') && path !== '/index.html')
    redirect(308, path.slice(0, -5) + event.url.search);
  if (path === '/tags') {
    const game = event.url.searchParams.get('game_id') ?? event.url.searchParams.get('game');
    redirect(302, game && /^\d+$/.test(game) ? '/game/' + game + '/edit' : '/?kind=game');
  }
  event.locals.getSession = () => (event.locals.session ??= loadSession(event));
  const start = performance.now();
  const response = await resolve(event, {
    transformPageChunk: ({ html }) =>
      html.replace('<html lang="ru">', '<html lang="' + languageTag[language] + '">'),
  });
  const html = response.headers.get('content-type')?.startsWith('text/html');
  if (html || event.isDataRequest) {
    const span = requestTrace(event);
    if (span) {
      // Resource Timing also covers SPA navigation without wrapping window.fetch.
      response.headers.append('Server-Timing', `ow;desc="00-${span.traceId}-${span.spanId}-01"`);
    }
  }
  if (html) {
    response.headers.set('Content-Language', languageTag[language]);
    response.headers.append('Vary', 'Accept-Language, Cookie, User-Agent');
  }
  requestDuration.record(performance.now() - start, {
    route: event.route.id ?? 'unmatched',
    method: event.request.method,
    status: response.status,
  });
  return response;
};

export const handleError: HandleServerError = ({ event, kind, error }) => {
  const status = kind === 'unknown' ? 500 : error.status;
  const message = translate(event.locals.language, 'Не удалось обработать запрос');
  if (status < 500) return { message };
  const traceId = requestTrace(event)?.traceId;
  event.tracing.root.setStatus({ code: SpanStatusCode.ERROR });
  logger.emit({
    body: 'Website request failed',
    severityText: 'ERROR',
    attributes: {
      'http.response.status_code': status,
      'http.route': event.route.id ?? 'unmatched',
      'ow.error.kind': kind,
    },
  });
  return {
    message,
    ...(traceId ? { trace_id: traceId } : {}),
  };
};
