<script lang="ts">
  import EntityEditor from '#lib/ui/EntityEditor.svelte';
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.entity.name} · Редактирование · Open Workshop</title><meta
    name="robots"
    content="noindex"
  />
</svelte:head>
<EntityEditor {data} />
