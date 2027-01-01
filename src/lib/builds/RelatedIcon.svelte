<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  let { logo, conflict = false }: { logo?: string; conflict?: boolean } = $props();
</script>

{#if logo}
  <img loading="lazy" src={logo} alt="" width="31" height="31" />
{:else}
  <span class:conflict><Icon name={conflict ? 'conflict' : 'link'} size={17} /></span>
{/if}

<style>
  img,
  span {
    width: 31px;
    height: 31px;
    object-fit: cover;
    flex-shrink: 0;
    border-radius: 4px;
  }
  span {
    display: grid;
    place-items: center;
    color: var(--link);
    background: #253446;
  }
  .conflict {
    color: #ffa097;
    background: #40272b;
  }
</style>
