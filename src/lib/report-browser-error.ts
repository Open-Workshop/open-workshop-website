import {
  ROOT_CONTEXT,
  SpanStatusCode,
  trace,
  isValidTraceId,
  type SpanContext,
} from '@opentelemetry/api';
import { TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';
import { describeError } from './browser-errors.ts';

export async function reportBrowserError(
  error: unknown,
  route: string,
  status: number,
  parent?: SpanContext,
) {
  const context = parent ? trace.setSpanContext(ROOT_CONTEXT, parent) : ROOT_CONTEXT;
  const attributes = { ...describeError(error, location.origin), route, status };
  // Forward just the allowlisted error attributes. The site records the failure
  // under the page span, without accepting arbitrary OTLP from the Internet.
  let exported: Promise<string | undefined> | undefined;
  const provider = new TracerProvider({
    spanProcessors: [
      {
        onStart() {},
        onEnd(span) {
          exported = send(span);
        },
        async forceFlush() {
          await exported;
        },
        async shutdown() {
          await exported;
        },
      },
    ],
  });
  const span = provider
    .getTracer('ow.browser')
    .startSpan('browser.page.error', { attributes }, context);
  span.setStatus({ code: SpanStatusCode.ERROR });
  span.end();
  return exported;
}

async function send(span: ReadableSpan) {
  const parent = span.parentSpanContext;
  const response = await fetch('/api/browser-error', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    headers: {
      'content-type': 'application/json',
      ...(parent ? { traceparent: `00-${parent.traceId}-${parent.spanId}-01` } : {}),
    },
    body: JSON.stringify(span.attributes),
    signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) return;
  const result = await response.json();
  const id: unknown = result?.trace_id;
  return typeof id === 'string' && isValidTraceId(id) ? id : undefined;
}
