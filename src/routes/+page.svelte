<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Catalog from '#lib/catalog/Catalog.svelte';
  const { t } = useLanguage();
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.game?.name ? data.game.name + ' · ' : ''}{t('Open Workshop — каталог модов')}</title>
  <meta name="description" content={t('Каталог игр, модов и модпаков Open Workshop.')} />
  <link rel="canonical" href={data.config.origin + '/'} />
</svelte:head>
<Catalog {data} />
