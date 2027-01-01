import type { PublicConfig } from '#lib/config.ts';
import type { Session } from './types';
import { invalidateAll } from '$app/navigation';

function hasCookie(name: string) {
  return document.cookie.split('; ').some((part) => part.startsWith(name + '='));
}
export function maintainSession(config: PublicConfig, getSession: () => Session) {
  let running = false,
    stopped = false;
  const timer = setInterval(check, config.sessionCheckIntervalMs);
  async function check() {
    if (stopped || running || !hasCookie('loginJS') || hasCookie('accessJS') || !getSession().known)
      return;
    running = true;
    const refresh = async () => {
      if (hasCookie('accessJS')) return;
      try {
        const response = await fetch(config.manager + '/sessions/current/refresh', {
          method: 'POST',
          credentials: 'include',
          signal: AbortSignal.timeout(config.requestTimeoutMs),
        });
        if (response.ok && !stopped) await invalidateAll();
      } catch {
        /* Retry on the next interval. */
      }
    };
    try {
      if (navigator.locks)
        await navigator.locks.request('ow-session-refresh', { ifAvailable: true }, async (lock) => {
          if (lock) await refresh();
        });
      else await refresh();
    } finally {
      running = false;
    }
  }
  void check();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
