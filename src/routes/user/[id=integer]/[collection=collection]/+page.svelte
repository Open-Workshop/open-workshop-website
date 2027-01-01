<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Catalog from '#lib/catalog/Catalog.svelte';
  import { page } from '$app/state';
  import { profileGamePickerReturn } from '#lib/catalog/query.ts';
  const { t } = useLanguage();
  let { data } = $props();
</script>

<svelte:head>
  <title
    >{data.profile.username} · {data.collectionKind === 'mod' ? t('Моды') : t('Модпаки')} · Open Workshop</title
  >
</svelte:head>
<div class="user-catalog">
  <a href={'/user/' + data.profile.id}>{data.profile.username}</a><span>›</span>
  {#if data.selectingGame}<a href={profileGamePickerReturn(page.url)}>
      {data.collectionKind === 'mod' ? t('Моды') : t('Модпаки')}
    </a><span>›</span>{t('Выбор игры')}
  {:else}{data.collectionKind === 'mod' ? t('Моды') : t('Модпаки')}{/if}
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
