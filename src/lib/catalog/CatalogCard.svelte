<script lang="ts">
  import type { CatalogCard } from '#lib/api/types.ts';
  import { shortText } from '#lib/description-codec.js';
  import CardImage from './CardImage.svelte';
  import CardMetrics from './CardMetrics.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Hash } from './blurhash-client';
  let {
    card,
    mode = 'grid',
    hash,
    href,
    expanded,
    onopen,
    selecting = false,
  }: {
    card: CatalogCard;
    mode?: 'grid' | 'table';
    hash?: Hash;
    href?: string;
    expanded?: boolean;
    onopen?: (target: HTMLElement) => void;
    selecting?: boolean;
  } = $props();
  function click(event: MouseEvent) {
    if (!onopen || selecting || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    onopen(event.currentTarget as HTMLElement);
  }
</script>

{#snippet grid()}
  <CardImage src={card.logo} {hash} />
  <div class="card-body">
    <strong>{card.name}</strong>{#if card.visibility === 1 || card.visibility === 2}<span
        class="visibility"
      >
        {card.visibility === 1 ? 'По ссылке' : 'Приватный'}
      </span>{/if}<CardMetrics {card} />
  </div>
{/snippet}
{#if mode === 'grid'}
  {#if href}<a
      class="card-button"
      {href}
      onclick={click}
      aria-expanded={selecting ? undefined : expanded}
      title={onopen && !selecting ? 'Быстрый просмотр' : undefined}
    >
      {@render grid()}
    </a>
  {:else}<div class="card-button card-static">{@render grid()}</div>{/if}
{:else}
  <div class="table-row">
    <div class="row-image"><CardImage src={card.logo} {hash} /></div>
    <div class="row-title">
      {#if href}<a
          class="row-toggle"
          {href}
          onclick={click}
          aria-expanded={selecting ? undefined : expanded}
          title={onopen && !selecting ? 'Быстрый просмотр' : undefined}
        >
          <strong>{card.name}</strong>
        </a>
      {:else}<strong class="row-toggle">{card.name}</strong>{/if}
      <div class="short">{shortText(card.shortDescription)}</div>
      {#if card.visibility === 1 || card.visibility === 2}<span class="visibility">
          {card.visibility === 1 ? 'По ссылке' : 'Приватный'}
        </span>{/if}
      <div class="mobile-metrics"><CardMetrics {card} compact /></div>
    </div>
    <div class="row-side"><CardMetrics {card} table /></div>
    {#if href && selecting}<a class="row-arrow" {href} aria-label={'Выбрать ' + card.name}>
        <Icon name="chevron" />
      </a>
    {:else if onopen && href}<a
        class="row-arrow"
        {href}
        aria-label={'Открыть страницу ' + card.name}
        title="Открыть страницу"
      >
        <Icon name="chevron" />
      </a>{/if}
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
  a.card-button:hover {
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
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 54px;
    padding: 6px 7px;
    text-align: left;
  }
  .row-image {
    width: 80px;
    height: 45px;
    flex: none;
    overflow: hidden;
    border-radius: 3px;
  }
  .row-image :global(.media) {
    min-height: 0;
    height: 100%;
  }
  .row-image :global(img) {
    height: 100%;
    width: 100%;
    object-fit: contain;
  }
  .row-title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row-toggle {
    display: block;
    color: var(--text);
    background: transparent;
    padding: 0;
    line-height: 1.1;
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  a.row-toggle:hover {
    background: var(--control);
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
    padding: 4px;
    align-self: center;
    color: var(--muted);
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
    .row-arrow {
      margin-left: auto;
    }
  }
</style>
