import type { ProfileGeneral } from './api/types.ts';

export type AvatarProfile = Pick<ProfileGeneral, 'id' | 'grade'> & { avatar_url?: string | null };

export function defaultAvatar(grade?: string) {
  return grade === 'SYSTEM' ? '/assets/images/avatar-bot.svg' : '/assets/images/avatar-user.svg';
}

export function avatarUrl(profile: AvatarProfile | null | undefined, manager: string) {
  if (!profile) return defaultAvatar();
  // Search results omit avatar_url. Only full profiles tell us when it's empty.
  if (!('avatar_url' in profile) || profile.avatar_url?.startsWith('local'))
    return `${manager}/profiles/${profile.id}/avatar`;
  return profile.avatar_url || defaultAvatar(profile.grade);
}
