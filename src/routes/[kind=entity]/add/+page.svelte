<script lang="ts">
  import EntityAdd from '#lib/ui/EntityAdd.svelte';
  let { data } = $props();
</script>

{#key data.kind + ':' + data.initialGame?.id}<EntityAdd {data} />{/key}
