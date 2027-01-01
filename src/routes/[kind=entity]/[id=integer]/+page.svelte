<script lang="ts">
  import { goto, invalidateAll } from '$app/navigation';
  import { useLanguage } from '#lib/i18n/context.ts';
  import AgeConfirmation from '#lib/ui/AgeConfirmation.svelte';
  const { t } = useLanguage();
  import EntityPage from '#lib/ui/EntityPage.svelte';
  let { data, params } = $props();
</script>

<svelte:head>
  {#if data.ageRequired || data.card.adult}
    <meta name="rating" content="adult" />
  {/if}
  {#if data.ageRequired}
    <title>{t('Контент 18+')} · Open Workshop</title>
  {:else}
    <title>{data.entity.name} · Open Workshop</title>
    <meta
      name="description"
      content={data.entity.short_description?.replace(/\[[^\]]+\]/g, '').slice(0, 200) ||
        data.entity.name}
    />
    <meta property="og:title" content={data.entity.name} />
    <meta property="og:image" content={data.card.logo} />
    <link rel="canonical" href={data.config.origin + '/' + data.kind + '/' + data.entity.id} />
  {/if}
</svelte:head>
{#if data.ageRequired}
  <AgeConfirmation
    context="page"
    modpack={params.kind === 'modpack'}
    onConfirm={invalidateAll}
    onCancel={() => void goto('/', { replaceState: true })}
  />
  <noscript><a href="/">{t('В каталог')}</a></noscript>
{:else}
  <EntityPage {data} config={data.config} session={data.session} />
{/if}
