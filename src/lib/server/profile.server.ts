import { translate } from '#lib/i18n/messages.ts';
import { error } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import type { M } from '#lib/api/types.ts';
import { fallbackAvatar } from '#lib/config.ts';
import { publicConfig } from './config.server';
import { requestClients, unwrap } from './upstream.server';
import { renderDescription } from './description.server';

export async function loadProfile(event: RequestEvent, user_id: number, settings = false) {
  const { manager, access } = requestClients(event);
  const permission = unwrap(
    await access.POST('/profile/{profile_id}', { params: { path: { profile_id: user_id } } }),
  );
  const session = await event.locals.getSession();
  const mine = session.id === user_id;
  if (!permission.info.public.value && !mine) error(403, permission.info.public.reason);
  if (settings && !mine && !Object.values(permission.edit).some((right) => right.value))
    error(403, translate(event.locals.language, 'Недостаточно прав для редактирования профиля'));
  const include: ('general' | 'rights' | 'private')[] = ['general'];
  if (settings && permission.edit.rights.value) include.push('rights');
  if (settings && (mine || permission.edit.rights.value)) include.push('private');
  const profile = unwrap(
    await manager.GET('/profiles/{user_id}', { params: { path: { user_id }, query: { include } } }),
  );
  if (!profile.general) error(404, translate(event.locals.language, 'Профиль не найден'));
  const general = {
    ...profile.general,
    avatar_url: !profile.general.avatar_url
      ? fallbackAvatar
      : profile.general.avatar_url.startsWith('local')
        ? publicConfig().manager + '/profiles/' + user_id + '/avatar'
        : profile.general.avatar_url,
  };
  return {
    profile: { ...profile, general },
    permission,
    mine,
    aboutHtml: renderDescription(general.about),
  };
}
