<script lang="ts">
  import { page } from '$app/state';
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import { shortText } from '#lib/description-codec.js';
  import { translateWhenVisible } from '#lib/description-translation.ts';
  import TranslationRetry from '#lib/ui/TranslationRetry.svelte';
  import CardImage from './CardImage.svelte';
  import CardMetrics from './CardMetrics.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Hash } from './blurhash-client';
  const { t, current } = useLanguage();
  let {
    card,
    mode = 'grid',
    hash,
    href,
    expanded,
    onopen,
    selecting = false,
    previewOnly = false,
    parked = false,
  }: {
    card: CatalogCard;
    mode?: 'grid' | 'table';
    hash?: Hash;
    href?: string;
    expanded?: boolean;
    onopen?: (target: HTMLElement) => void;
    selecting?: boolean;
    previewOnly?: boolean;
    parked?: boolean;
  } = $props();
  let summary = $state('');
  let failed = $state(false);
  let attempt = $state(0);
  let shortNode = $state<HTMLDivElement>();
  const translation = $derived({
    attempt,
    input: {
      kind: card.kind,
      id: card.id,
      field: 'short_description' as const,
      target: current(),
      source: card.shortDescription,
    },
  });
  let completed: typeof translation | undefined;
  $effect(() => {
    if (!shortNode || mode !== 'table' || previewOnly || !href || page.data.readOnlyCrawler) return;
    // Reuse a finished translation when its row comes back into view.
    const request = translation;
    if (completed === request) return;
    failed = false;
    summary = '';
    return translateWhenVisible(shortNode, request.input, (data) => {
      failed = data === null;
      summary = data?.summary ?? '';
      if (data === null || data.html !== undefined) completed = request;
    });
  });
  function click(event: MouseEvent) {
    if (page.data.readOnlyCrawler) return;
    if (!onopen || selecting || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    onopen(event.currentTarget as HTMLElement);
  }
</script>

{#snippet grid()}
  {#if parked}{card.name}{:else}
    <CardImage src={card.logo} {hash} storage={href ? page.data.config?.storage : undefined} />
    <div class="card-body">
      <strong>
        <AdultBadge adult={card.adult} />{card.name}
      </strong>{#if card.visibility === 1 || card.visibility === 2}<span class="visibility">
          {card.visibility === 1 ? t('По ссылке') : t('Приватный')}
        </span>{/if}<CardMetrics {card} />
    </div>
  {/if}
{/snippet}
{#snippet tableContent()}
  {#if parked}{card.name}{:else}
    <div class="row-image" class:game={card.kind === 'game'}>
      <CardImage src={card.logo} {hash} thumbnail />
    </div>
    <div class="row-title">
      <strong><AdultBadge adult={card.adult} />{card.name}</strong>
      <div class="short" bind:this={shortNode}>
        {summary || shortText(card.shortDescription, t('Описание с изображениями'))}
      </div>
      {#if card.visibility === 1 || card.visibility === 2}<span class="visibility">
          {card.visibility === 1 ? t('По ссылке') : t('Приватный')}
        </span>{/if}
      <div class="mobile-metrics"><CardMetrics {card} compact /></div>
    </div>
    <div class="row-side"><CardMetrics {card} table /></div>
    {#if href}<span class="row-arrow" aria-hidden="true">
        <Icon name={onopen && !selecting ? 'expand' : 'chevron'} active={expanded} />
      </span>{/if}
  {/if}
{/snippet}
{#if mode === 'grid'}
  {#if previewOnly && onopen}<button
      class="card-button preview-button"
      type="button"
      aria-expanded={expanded}
      onclick={(event) => onopen?.(event.currentTarget)}
      title={t('Быстрый просмотр')}
    >
      {@render grid()}
    </button>{:else if href}<a
      class="card-button"
      {href}
      onclick={click}
      aria-expanded={selecting ? undefined : expanded}
      title={onopen && !selecting ? t('Быстрый просмотр') : undefined}
    >
      {@render grid()}
    </a>
  {:else}<div class="card-button card-static">{@render grid()}</div>{/if}
{:else}
  <div class="table-row">
    {#if previewOnly && onopen}<button
        class="row-toggle row-content preview-button"
        type="button"
        aria-expanded={expanded}
        onclick={(event) => onopen?.(event.currentTarget)}
        title={t('Быстрый просмотр')}
      >
        {@render tableContent()}
      </button>{:else if href}<a
        class="row-toggle row-content"
        {href}
        onclick={click}
        aria-expanded={selecting ? undefined : expanded}
        title={onopen && !selecting ? t('Быстрый просмотр') : undefined}
      >
        {@render tableContent()}
      </a>
    {:else}<div class="row-content">{@render tableContent()}</div>{/if}
    {#if failed && !parked}<TranslationRetry compact retry={() => attempt++} />{/if}
  </div>
{/if}

<style>
  .card-button {
    color: var(--text);
    width: 100%;
    display: block;
    padding: 0;
    text-align: left;
    background: var(--card);
    border-radius: 3px;
    overflow: hidden;
  }
  :is(a, button).card-button:hover {
    background: var(--control);
    color: var(--text);
  }
  .card-body {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 5px 8px 7px;
  }
  .card-body strong {
    font-size: 15px;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .table-row {
    display: flex;
    align-items: stretch;
    width: 100%;
    min-height: 54px;
    text-align: left;
  }
  .row-content {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
    padding: 6px 7px;
    border-radius: 3px;
  }
  :is(a, button).row-content:hover,
  :is(a, button).row-content:focus-visible {
    color: var(--text);
    background: var(--control);
    text-decoration: none;
  }
  .row-image {
    width: 80px;
    height: 45px;
    flex: none;
  }
  .row-image.game {
    width: 96px;
  }
  .row-title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row-toggle {
    color: var(--text);
    background: transparent;
    line-height: 1.1;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .short {
    color: var(--muted);
    line-height: 22px;
    font-size: 14px;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .visibility {
    align-self: start;
    padding: 1px 5px;
    border: 1px solid var(--line);
    background: var(--surface);
    border-radius: 3px;
    color: var(--muted);
    font-size: 11px;
    width: max-content;
  }
  .mobile-metrics {
    display: none;
  }
  .row-side {
    display: grid;
    align-content: center;
  }
  .row-arrow {
    border: 0;
    background: transparent;
    padding: 4px 9px;
    display: flex;
    align-items: center;
    flex: none;
    color: var(--muted);
  }
  .preview-button {
    border: 0;
    text-align: left;
  }
  :is(a, button).row-content:hover .row-arrow {
    color: var(--text);
  }
  @media (max-width: 912px) {
    .row-side {
      display: none;
    }
    .mobile-metrics {
      display: block;
    }
    .row-image {
      width: 74px;
      height: 44px;
    }
    .row-image.game {
      width: 80px;
    }
    .row-arrow {
      margin-left: auto;
    }
  }
</style>
