import { isSpanContextValid, TraceFlags } from '@opentelemetry/api';
import type { RequestEvent } from '@sveltejs/kit';

export function requestTrace(event: Pick<RequestEvent, 'tracing'>) {
  const span = event.tracing.root.spanContext();
  return isSpanContextValid(span) && span.traceFlags & TraceFlags.SAMPLED ? span : undefined;
}
