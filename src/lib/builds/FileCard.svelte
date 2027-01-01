<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Snippet } from 'svelte';
  let {
    name,
    size,
    date,
    pending,
    remove,
    children,
    disabled = false,
  }: {
    name: string;
    size?: number | null;
    date?: string;
    pending?: string;
    remove?: () => void;
    children?: Snippet;
    disabled?: boolean;
  } = $props();
  const { t, formatSize } = useLanguage();
</script>

<div class="summary" class:old={!remove} class:withTags={!!children}>
  <Icon name="archive" size={31} />
  <div class="body">
    <div class="name">
      <b>{name}</b>{#if children}<small>{formatSize(size)}</small>{/if}
    </div>
    {#if children && pending}<small class="pending">{pending}</small>{/if}
    {#if children}{@render children()}{:else}<small>
        {formatSize(size)}{#if date}　·　{date}{/if}{#if pending}
          · <span class="pending">{pending}</span>{/if}
      </small>{/if}
  </div>
  {#if remove}
    <button type="button" {disabled} aria-label={t('Убрать файл')} onclick={remove}>
      <Icon name="close" />
    </button>
  {/if}
</div>

<style>
  .summary {
    display: flex;
    align-items: center;
    gap: 15px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--background);
    padding: 10px 12px;
    min-height: 69px;
  }
  .summary.old {
    opacity: 0.7;
  }
  .summary > :global(svg) {
    color: #b4a1ff;
    flex: none;
  }
  .body {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .name {
    display: flex;
    gap: 4px 12px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    font-size: 16px;
  }
  .name small {
    white-space: nowrap;
  }
  small {
    font-size: 13px;
    color: var(--muted);
  }
  .pending {
    color: var(--link);
  }
  button {
    flex: none;
    padding: 0;
    width: 36px;
    height: 36px;
  }
  .withTags {
    align-items: flex-start;
    padding: 14px;
  }
  .withTags button {
    border: 0;
    background: transparent;
    width: 24px;
    height: 24px;
  }
  @media (max-width: 520px) {
    .summary {
      gap: 8px;
      padding: 9px;
    }
    .name {
      font-size: 14px;
    }
  }
</style>
