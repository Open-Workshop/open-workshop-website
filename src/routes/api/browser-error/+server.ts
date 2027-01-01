import { json } from '@sveltejs/kit';
import { logs, SpanStatusCode } from '@opentelemetry/api';
import { isBrowserError } from '#lib/browser-errors.ts';
import { requestTrace } from '#lib/server/request-trace.server.ts';
import type { RequestHandler } from './$types';

const logger = logs.getLogger('ow.browser');

export const POST: RequestHandler = async (event) => {
  const { request, url, tracing } = event;
  const headers = request.headers;
  if (headers.get('origin') !== url.origin || headers.get('content-type') !== 'application/json')
    return new Response(null, { status: 403 });
  const size = Number(headers.get('content-length'));
  if (!size || size > 512) return new Response(null, { status: 413 });
  const report: unknown = await request.json().catch(() => null);
  if (!isBrowserError(report)) return new Response(null, { status: 400 });
  const attributes = {
    'ow.browser.route': report.route,
    'ow.browser.status': report.status,
    'ow.browser.frame': report.frame,
    'error.type': report.type,
  };
  tracing.root.setAttributes(attributes);
  tracing.root.addEvent('browser.page.error', attributes);
  tracing.root.setStatus({ code: SpanStatusCode.ERROR });
  logger.emit({ severityText: 'ERROR', body: 'Browser page failed', attributes });
  return json(
    { trace_id: requestTrace(event)?.traceId },
    { headers: { 'cache-control': 'no-store' } },
  );
};
