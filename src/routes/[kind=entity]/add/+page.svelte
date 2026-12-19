<script lang="ts">
  import EntityAdd from '#lib/ui/EntityAdd.svelte';
  let { data } = $props();
</script>

{#key data.kind}<EntityAdd {data} />{/key}
