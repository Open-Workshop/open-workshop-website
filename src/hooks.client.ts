import type { HandleClientError } from '@sveltejs/kit/hooks';
import { pageTrace } from '#lib/browser-errors.ts';

export const handleError: HandleClientError = async ({ error, kind, event }) => {
  const status = kind === 'unknown' ? 500 : error.status;
  if (status < 500) return;
  let traceId: string | undefined;
  try {
    const parent = pageTrace(event.url, [
      ...performance.getEntriesByType('resource').reverse(),
      ...performance.getEntriesByType('navigation'),
    ]);
    traceId = parent?.traceId;
    const report = import('#lib/report-browser-error.ts').then(({ reportBrowserError }) =>
      reportBrowserError(error, event.route.id ?? '/', status, parent),
    );
    // A slow or unreachable collector must not prevent the error page from rendering.
    if (traceId) void report.catch(() => {});
    else
      traceId = await Promise.race([
        report,
        new Promise<undefined>((done) => setTimeout(done, 1200)),
      ]);
  } catch {
    // If reporting fails, the original page request can still be looked up.
  }
  return traceId ? { trace_id: traceId } : undefined;
};
