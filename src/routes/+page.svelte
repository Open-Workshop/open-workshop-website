<script lang="ts">
  import Catalog from '#lib/catalog/Catalog.svelte';
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.game?.name ? data.game.name + ' · ' : ''}Open Workshop — каталог модов</title>
  <meta name="description" content="Каталог игр, модов и модпаков Open Workshop." />
  <link rel="canonical" href={data.config.origin + '/'} />
</svelte:head>
<Catalog {data} />
