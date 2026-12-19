import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { loadSession } from '#lib/server/session.server.ts';
import { config } from '#lib/server/config.server.ts';
import { trace, logs, metrics } from '@opentelemetry/api';

const requestDuration = metrics
  .getMeter('open-workshop-website')
  .createHistogram('ow.website.request.duration', { unit: 'ms' });
const logger = logs.getLogger('open-workshop-website');

export const handle: Handle = async ({ event, resolve }) => {
  config();
  const path = event.url.pathname;
  if (path === '/index' || path === '/index.html') redirect(308, '/' + event.url.search);
  if (path.endsWith('.html') && path !== '/index.html')
    redirect(308, path.slice(0, -5) + event.url.search);
  if (path === '/tags') {
    const game = event.url.searchParams.get('game_id') ?? event.url.searchParams.get('game');
    redirect(302, game && /^\d+$/.test(game) ? '/game/' + game + '/edit' : '/?kind=game');
  }
  event.locals.getSession = () => (event.locals.session ??= loadSession(event));
  const start = performance.now();
  const response = await resolve(event);
  requestDuration.record(performance.now() - start, {
    route: event.route.id ?? 'unmatched',
    method: event.request.method,
    status: response.status,
  });
  return response;
};

export const handleError: HandleServerError = ({ event, kind, error }) => {
  const status = kind === 'framework' ? error.status : kind === 'validation' ? 400 : 500;
  logger.emit({
    body: 'Website request failed',
    severityText: 'ERROR',
    attributes: {
      'http.response.status_code': status,
      'http.route': event.route.id ?? 'unmatched',
    },
  });
  const span = trace.getActiveSpan();
  return {
    message: 'Не удалось обработать запрос',
    ...(span ? { trace_id: span.spanContext().traceId } : {}),
  };
};
