<script lang="ts">
  import { avatarUrl, defaultAvatar, type AvatarProfile } from '#lib/avatar.ts';

  let {
    profile,
    manager,
    size,
    mobileSize,
    framed = false,
  }: {
    profile: AvatarProfile | null | undefined;
    manager: string;
    size: number;
    mobileSize?: number;
    framed?: boolean;
  } = $props();
</script>

<img
  src={avatarUrl(profile, manager)}
  alt=""
  width={size}
  height={size}
  class:framed
  style:--mobile-size={(mobileSize ?? size) + 'px'}
  onerror={({ currentTarget }) => {
    const url = defaultAvatar(profile?.grade);
    if (currentTarget.getAttribute('src') !== url) currentTarget.setAttribute('src', url);
  }}
/>

<style>
  img {
    flex: none;
    object-fit: cover;
    border-radius: 4px;
  }
  .framed {
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  @media (max-width: 912px) {
    img {
      width: var(--mobile-size);
      height: var(--mobile-size);
    }
  }
</style>
