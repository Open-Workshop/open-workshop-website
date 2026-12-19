import { json } from '@sveltejs/kit';
import { required, positive, config } from '#lib/server/config.server.ts';
let cached: { status: string; uptime: number | null; until: number } | undefined;
let pending: Promise<typeof cached> | undefined;
function classify(value: unknown) {
  if (value === 1 || value === 'up' || value === 'operational') return 'up';
  if (value === 0 || value === 'down' || value === 'offline') return 'down';
  if (value === 2 || value === 3 || value === 'pending' || value === 'maintenance')
    return 'degraded';
  return 'unknown';
}
async function update() {
  const response = await fetch(required('OW_STATUS_HEARTBEAT_URL'), {
    signal: AbortSignal.timeout(config().requestTimeoutMs),
  });
  if (!response.ok) throw new Error('Status unavailable');
  const data = (await response.json()) as {
    heartbeatList?: Record<string, { status: unknown }[]>;
    uptimeList?: Record<string, number>;
    status?: unknown;
  };
  const statuses = Object.values(data.heartbeatList ?? {}).map((entries) =>
    classify(entries.at(-1)?.status),
  );
  const uptime = Object.values(data.uptimeList ?? {}).filter((value) => Number.isFinite(value));
  const status = statuses.includes('down')
    ? 'down'
    : statuses.includes('degraded')
      ? 'degraded'
      : statuses.length && statuses.every((value) => value === 'up')
        ? 'up'
        : classify(data.status);
  cached = {
    status,
    uptime: uptime.length ? Math.min(...uptime) * (Math.max(...uptime) <= 1 ? 100 : 1) : null,
    until: Date.now() + positive('OW_STATUS_CACHE_TTL_MS'),
  };
  return cached;
}
export async function GET() {
  if (!cached || Date.now() > cached.until) {
    pending ??= update()
      .catch(() => cached)
      .finally(() => {
        pending = undefined;
      });
    await pending;
  }
  return json({
    status: cached?.status ?? 'unknown',
    uptime: cached?.uptime ?? null,
    stale: !cached || Date.now() > cached.until,
  });
}
