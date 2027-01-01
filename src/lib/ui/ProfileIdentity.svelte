<script lang="ts">
  import Avatar from './Avatar.svelte';
  import type { AvatarProfile } from '#lib/avatar.ts';

  let {
    profile,
    name,
    manager,
    size,
    roleLabel,
  }: {
    profile?: AvatarProfile | null;
    name: string;
    manager: string;
    size: number;
    roleLabel?: string;
  } = $props();
</script>

<Avatar {profile} {manager} {size} />
<span class="identity">
  <strong>{name}</strong>
  {#if roleLabel || profile?.grade}
    <small>{roleLabel ?? ''}{roleLabel && profile?.grade ? ' · ' : ''}{profile?.grade ?? ''}</small>
  {/if}
</span>

<style>
  .identity {
    min-width: 0;
    overflow-wrap: anywhere;
    text-align: left;
  }
  small {
    display: block;
    font-size: 12px;
    color: var(--muted);
    font-weight: 400;
  }
</style>
