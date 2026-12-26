<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Snippet } from 'svelte';
  const { t, formatNumber, formatSize } = useLanguage();
  let {
    card,
    mobile = false,
    actions,
  }: { card: CatalogCard; mobile?: boolean; actions?: Snippet } = $props();
</script>

<div class="preview-content" class:inline={!mobile}>
  {#if mobile}<div>
      <h2>{card.name}</h2>
      <div class="preview-meta">
        <span>
          <Icon name="download" />{formatNumber(card.downloads)}
        </span>{#if card.kind === 'mod'}<span>
            <Icon name="archive" />{formatSize(card.sizeDirect)}
          </span><span><Icon name="package" />{formatSize(card.sizeUnpacked)}</span><span>
            <Icon name="torrent" />{formatSize(card.sizeTorrent)}
          </span>{/if}
      </div>
    </div>{/if}
  <div class="description">{@html card.shortHtml || t('<p>Описание отсутствует.</p>')}</div>
  {#if actions}
    <div class="preview-actions">{@render actions()}</div>
  {/if}
</div>

<style>
  .preview-content {
    animation: preview-in 150ms ease-out;
    display: grid;
    gap: 14px;
  }
  @keyframes preview-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .preview-meta {
    display: flex;
    gap: 9px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 12px;
  }
  .preview-meta span {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .preview-content .description {
    max-height: 340px;
    overflow: auto;
  }
  .preview-content.inline {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .preview-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    flex-shrink: 0;
  }
</style>
