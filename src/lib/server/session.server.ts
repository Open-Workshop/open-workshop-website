import type { RequestEvent } from '@sveltejs/kit';
import type { Session } from '#lib/api/types.ts';
import { requestClients, unwrap } from './upstream.server';
import { publicConfig } from './config.server';
import { fallbackAvatar } from '#lib/config.ts';
import { trace } from '@opentelemetry/api';

export async function loadSession(event: RequestEvent): Promise<Session> {
  const anonymous: Session = {
    authenticated: false,
    known: true,
    id: null,
    profile: null,
    canAddMod: false,
    canAddModpack: false,
    canAddGame: false,
  };
  const { manager, access } = requestClients(event);
  try {
    const context = unwrap(await access.POST('/context'));
    if (!context.authenticated || !context.owner_id || context.owner_id <= 0) return anonymous;
    const id = context.owner_id;
    trace.getActiveSpan()?.setAttribute('enduser.id', String(id));
    const [profile, mod, modpack, game] = await Promise.allSettled([
      manager.GET('/profiles/{user_id}', {
        params: { path: { user_id: id }, query: { include: ['general'] } },
      }),
      access.PUT('/mod'),
      access.PUT('/modpack'),
      access.PUT('/game'),
    ]);
    function allowed(
      result: PromiseSettledResult<{ response: Response; data?: { add?: { value: boolean } } }>,
    ) {
      return (
        result.status === 'fulfilled' &&
        result.value.response.ok &&
        result.value.data?.add?.value === true
      );
    }
    let general =
      profile.status === 'fulfilled' && profile.value.response.ok
        ? (profile.value.data?.general ?? null)
        : null;
    if (general)
      general = {
        ...general,
        avatar_url: !general.avatar_url
          ? fallbackAvatar
          : general.avatar_url.startsWith('local')
            ? `${publicConfig().manager}/profiles/${id}/avatar`
            : general.avatar_url,
      };
    return {
      authenticated: true,
      known: true,
      id,
      profile: general,
      canAddMod: allowed(mod),
      canAddModpack: allowed(modpack),
      canAddGame: allowed(game),
    };
  } catch {
    return { ...anonymous, known: false };
  }
}
