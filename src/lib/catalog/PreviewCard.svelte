<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  const mobile = new MediaQuery('(max-width: 912px)');
</script>

<script lang="ts">
  import { on } from 'svelte/events';
  import type { CatalogCard } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Hash } from './blurhash-client';
  import CatalogCardView from './CatalogCard.svelte';
  import CatalogPreviewOverlay from './CatalogPreviewOverlay.svelte';

  let {
    card,
    selected = $bindable(),
    mode = 'grid',
    hash,
    gameSelectionHref,
  }: {
    card: CatalogCard;
    selected: CatalogCard | null;
    mode?: 'grid' | 'table';
    hash?: Hash;
    gameSelectionHref?: string;
  } = $props();

  const { t } = useLanguage();
  const expanded = $derived(selected?.kind === card.kind && selected.id === card.id);
  const href = $derived(
    gameSelectionHref ??
      (card.kind === 'game' ? '/?kind=mod&game=' + card.id : '/' + card.kind + '/' + card.id),
  );
  let trigger: HTMLElement | undefined;

  function toggle(target: HTMLElement) {
    trigger = target;
    selected = expanded ? null : card;
  }
  function close() {
    selected = null;
    trigger?.focus({ preventScroll: true });
  }
  $effect(() => {
    if (!expanded || mobile.current) return;
    function outside(event: Event) {
      if (event.target instanceof Element && !event.target.closest('[data-card-id]'))
        selected = null;
    }
    const pointer = on(window, 'pointerdown', outside);
    const focus = on(window, 'focusin', outside);
    const key = on(window, 'keydown', (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    });
    return () => {
      pointer();
      focus();
      key();
    };
  });
</script>

<CatalogCardView
  {card}
  {mode}
  {hash}
  {href}
  {expanded}
  selecting={Boolean(gameSelectionHref)}
  onopen={toggle}
/>
{#if expanded}
  <CatalogPreviewOverlay {card} {mode} mobile={mobile.current} onClose={close}>
    {#snippet actions()}
      <a class="primary" {href}>
        {card.kind === 'game'
          ? gameSelectionHref
            ? t('Выбрать игру')
            : t('К каталогу игры')
          : t('Подробнее')}<Icon name="chevron" />
      </a>
      {#if card.kind === 'game'}
        <a class="game-detail-link" href={'/game/' + card.id}>
          {t('Об игре')}<Icon name="chevron" />
        </a>
      {/if}
    {/snippet}
  </CatalogPreviewOverlay>
{/if}

<style>
  .game-detail-link {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 4px;
    color: var(--focus);
  }
</style>
