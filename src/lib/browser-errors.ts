// Only send a framework error code and a location in our own compiled JS.
// Exception messages and stack traces can contain page text, URLs or user input.
const errors = ['TypeError', 'SyntaxError', 'RangeError', 'ReferenceError', 'URIError', 'Error'];
const locationPattern = /^(?:chunks|nodes|entry)\/[\w.-]{1,90}\.js:\d{1,8}:\d{1,8}$/;
const codePattern = /^svelte\.[a-z_]{1,64}$/;

export function describeError(error: unknown, origin: string) {
  const report = { type: 'Error', frame: '' };
  if (!(error instanceof Error)) return report;
  const code = error.message?.match(/https:\/\/svelte\.dev\/e\/([a-z_]{1,64})\b/)?.[1];
  if (code) report.type = 'svelte.' + code;
  else if (errors.includes(error.name)) report.type = error.name;
  for (const line of error.stack?.split('\n').slice(0, 20) ?? []) {
    const frame = line.split(origin + '/_app/immutable/')[1]?.replace(/\)$/, '');
    if (frame && locationPattern.test(frame)) {
      report.frame = frame;
      break;
    }
  }
  return report;
}

export function isBrowserError(value: unknown): value is {
  type: string;
  frame: string;
  route: string;
  status: number;
} {
  if (!value || typeof value !== 'object') return false;
  const { type, frame, route, status } = value as Record<string, unknown>;
  return (
    typeof type === 'string' &&
    (errors.includes(type) || codePattern.test(type)) &&
    typeof frame === 'string' &&
    (frame === '' || locationPattern.test(frame)) &&
    typeof route === 'string' &&
    /^\/[a-zA-Z0-9_=\[\]\/-]{0,120}$/.test(route) &&
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 500 &&
    status <= 599
  );
}

type TimingEntry = Pick<PerformanceEntry, 'name' | 'entryType'> & {
  serverTiming?: readonly Pick<PerformanceServerTiming, 'name' | 'description'>[];
};

export function pageTrace(url: URL, entries: TimingEntry[]) {
  const dataPath = url.pathname.replace(/\/$/, '') + '/__data.json';
  for (const entry of entries) {
    if (!entry.name.startsWith(url.origin + '/')) continue;
    const target = new URL(entry.name);
    if (target.origin !== url.origin) continue;
    if (
      entry.entryType === 'navigation'
        ? target.pathname !== url.pathname
        : target.pathname !== dataPath
    )
      continue;
    target.searchParams.delete('x-sveltekit-invalidated');
    target.searchParams.delete('x-sveltekit-trailing-slash');
    if (target.searchParams.toString() !== url.searchParams.toString()) continue;
    const parent = entry.serverTiming?.find((metric) => metric.name === 'ow')?.description;
    const match = parent?.match(/^00-([a-f0-9]{32})-([a-f0-9]{16})-01$/);
    if (match && !/^0+$/.test(match[1]) && !/^0+$/.test(match[2]))
      return { traceId: match[1], spanId: match[2], traceFlags: 1, isRemote: true };
    return;
  }
}
