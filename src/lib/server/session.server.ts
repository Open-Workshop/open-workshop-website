import type { RequestEvent } from '@sveltejs/kit';
import type { Session } from '#lib/api/types.ts';
import { requestClients, unwrap } from './upstream.server';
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
    genreRights: { add: false, edit: false, delete: false },
  };
  if (event.locals.crawler.ai) return anonymous;
  const { manager, access } = requestClients(event);
  try {
    const context = unwrap(await access.POST('/context'));
    if (!context.authenticated || !context.owner_id || context.owner_id <= 0) return anonymous;
    const id = context.owner_id;
    trace.getActiveSpan()?.setAttribute('enduser.id', String(id));
    const [profile, mod, modpack, game, genres] = await Promise.allSettled([
      manager.GET('/profiles/{user_id}', {
        params: { path: { user_id: id }, query: { include: ['general'] } },
      }),
      access.PUT('/mod'),
      access.PUT('/modpack'),
      access.PUT('/game'),
      access.PATCH('/genres'),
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
    const general =
      profile.status === 'fulfilled' && profile.value.response.ok
        ? (profile.value.data?.general ?? null)
        : null;
    const genreAccess =
      genres.status === 'fulfilled' && genres.value.response.ok && genres.value.data?.authenticated
        ? genres.value.data
        : null;
    return {
      authenticated: true,
      known: true,
      id,
      profile: general,
      canAddMod: allowed(mod),
      canAddModpack: allowed(modpack),
      canAddGame: allowed(game),
      genreRights: {
        add: genreAccess?.add.value === true,
        edit: genreAccess?.edit.value === true,
        delete: genreAccess?.delete.value === true,
      },
    };
  } catch {
    return { ...anonymous, known: false };
  }
}
