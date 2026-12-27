<script lang="ts">
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import CardMetrics from './CardMetrics.svelte';
  import type { Snippet } from 'svelte';
  const { t } = useLanguage();
  let {
    card,
    mobile = false,
    actions,
  }: { card: CatalogCard; mobile?: boolean; actions?: Snippet } = $props();
</script>

<div class="preview-content" class:inline={!mobile}>
  {#if mobile}<div>
      <h2><AdultBadge adult={card.adult} />{card.name}</h2>
      <CardMetrics {card} preview />
    </div>{/if}
  <div class="description">{@html card.shortHtml || t('<p>Описание отсутствует.</p>')}</div>
  {@render actions?.()}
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
  .preview-content .description {
    max-height: 340px;
    overflow: auto;
  }
  .preview-content.inline {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
</style>
