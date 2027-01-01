<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';

  let { mods = {} }: { mods?: Record<string, string> } = $props();
  const { t } = useLanguage();
  const entries = $derived(Object.entries(mods));
</script>

{#if entries.length}
  <aside>
    <strong>{t('Установите отдельно')}</strong>
    <ul>
      {#each entries as [id, name] (id)}
        <li><a href={'/mod/' + id} target="_blank" rel="noopener noreferrer">{name}</a></li>
      {/each}
    </ul>
  </aside>
{/if}

<style>
  aside,
  ul {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem 0.8rem;
  }

  aside {
    padding: 0.75rem 0;
    overflow-wrap: anywhere;
  }

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
</style>
