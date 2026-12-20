<script lang="ts">
  import Catalog from '#lib/catalog/Catalog.svelte';
  import { page } from '$app/state';
  import { profileGamePickerReturn } from '#lib/catalog/query.ts';
  let { data } = $props();
</script>

<svelte:head>
  <title
    >{data.profile.username} · {data.collectionKind === 'mod' ? 'Моды' : 'Модпаки'} · Open Workshop</title
  >
</svelte:head>
<div class="user-catalog">
  <a href={'/user/' + data.profile.id}>{data.profile.username}</a><span>›</span>
  {#if data.selectingGame}<a href={profileGamePickerReturn(page.url)}>{data.collectionKind === 'mod' ? 'Моды' : 'Модпаки'}</a><span>›</span>Выбор игры
  {:else}{data.collectionKind === 'mod' ? 'Моды' : 'Модпаки'}{/if}
</div>
<Catalog {data} />

<style>
  .user-catalog {
    display: flex;
    gap: 8px;
    padding: 12px 16px;
    font-size: 15px;
    color: var(--muted);
  }
  .user-catalog a {
    color: var(--text);
  }
</style>
