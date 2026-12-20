<script lang="ts">
  import type { CatalogCard } from '#lib/api/types.ts';
  import { formatNumber, formatSize } from '#lib/format.ts';
  import Icon from '#lib/ui/Icon.svelte';
  let {
    card,
    table = false,
    compact = false,
  }: { card: CatalogCard; table?: boolean; compact?: boolean } = $props();
</script>

{#if table}
  <div class="table-metrics">
    <span><Icon name="download" />{formatNumber(card.downloads)}</span>
    {#if card.kind === 'mod'}<span>
        <small title="Распакованный размер">
          <Icon name="package" size={13} />{formatSize(card.sizeUnpacked)}
        </small><small title="Прямое скачивание">
          <Icon name="archive" size={13} />{formatSize(card.sizeDirect)}
        </small>
      </span>
    {:else if card.kind === 'game'}<span>{formatNumber(card.modsCount)} модов</span>
    {:else}<span>{card.rating ?? 0}%</span>{/if}
  </div>
{:else}
  <div class="metrics">
    <span title="Скачивания"><Icon name="download" size={14} />{formatNumber(card.downloads)}</span>
    {#if card.kind === 'mod'}{#if !compact}<span title="Распакованный размер">
          <Icon name="package" size={13} />{formatSize(card.sizeUnpacked)}
        </span>{/if}<span title="Размер прямого скачивания">
        <Icon name="archive" size={13} />{formatSize(card.sizeDirect)}
      </span>
    {:else if card.kind === 'game'}<span>{formatNumber(card.modsCount)} модов</span>{:else}<span
        title="Рейтинг"
      >
        {card.rating ?? 0}%
      </span>{/if}
  </div>
{/if}

<style>
  .metrics {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: var(--muted);
    gap: 5px;
    flex-wrap: wrap;
  }
  .metrics span,
  .table-metrics span {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .table-metrics {
    display: grid;
    grid-template-columns: 110px 130px;
    align-items: center;
    gap: 8px;
    text-align: right;
    font-size: 14px;
    color: var(--secondary);
  }
  .table-metrics span {
    justify-content: flex-end;
  }
  .table-metrics span:last-child {
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }
  small {
    font-size: 12px;
    color: var(--muted);
    display: flex;
    align-items: center;
    gap: 3px;
  }
  @media (max-width: 468px) {
    .metrics {
      font-size: 11px;
    }
    .metrics span {
      gap: 2px;
    }
  }
  @media (max-width: 744px) {
    .table-metrics {
      display: none;
    }
  }
</style>
