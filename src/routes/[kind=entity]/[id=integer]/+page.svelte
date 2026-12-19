<script lang="ts">
  import EntityPage from '#lib/ui/EntityPage.svelte';
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.entity.name} · Open Workshop</title>
  <meta
    name="description"
    content={data.entity.short_description?.replace(/\[[^\]]+\]/g, '').slice(0, 200) ||
      data.entity.name}
  />
  <meta property="og:title" content={data.entity.name} />
  <meta property="og:image" content={data.card.logo} />
  <link rel="canonical" href={data.config.origin + '/' + data.kind + '/' + data.entity.id} />
</svelte:head>
<EntityPage {data} config={data.config} session={data.session} />
