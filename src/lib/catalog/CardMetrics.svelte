<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  const { t, formatNumber, formatSize, plural } = useLanguage();
  let {
    card,
    table = false,
    compact = false,
    preview = false,
  }: { card: CatalogCard; table?: boolean; compact?: boolean; preview?: boolean } = $props();
</script>

{#if table}
  <div class="table-metrics">
    <span><Icon passive name="download" />{formatNumber(card.downloads)}</span>
    {#if card.kind === 'mod'}<span>
        <small title={t('Распакованный размер')}>
          <Icon passive name="package" size={13} />{formatSize(card.sizeUnpacked)}
        </small><small title={t('Прямое скачивание')}>
          <Icon passive name="archive" size={13} />{formatSize(card.sizeDirect)}
        </small>
      </span>
    {:else if card.kind === 'game'}<span>
        {formatNumber(card.modsCount)}
        {plural(card.modsCount ?? 0, t('мод'), t('мода'), t('модов'))}
      </span>
    {:else}<span>{card.rating ?? 0}%</span>{/if}
  </div>
{:else}
  <div class="metrics" class:preview>
    <span title={t('Скачивания')}>
      <Icon passive name="download" size={14} />{formatNumber(card.downloads)}
    </span>
    {#if card.kind === 'mod'}{#if !compact}<span title={t('Распакованный размер')}>
          <Icon passive name="package" size={13} />{formatSize(card.sizeUnpacked)}
        </span>{/if}<span title={t('Размер прямого скачивания')}>
        <Icon passive name="archive" size={13} />{formatSize(card.sizeDirect)}
      </span>
      {#if preview}<span title={t('Через торрент')}>
          <Icon passive name="torrent" size={13} />{formatSize(card.sizeTorrent)}
        </span>{/if}
    {:else if card.kind === 'game'}<span>
        {formatNumber(card.modsCount)}
        {plural(card.modsCount ?? 0, t('мод'), t('мода'), t('модов'))}
      </span>{:else}<span title={t('Рейтинг')}>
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
  .metrics.preview {
    justify-content: flex-start;
    gap: 5px 9px;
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
