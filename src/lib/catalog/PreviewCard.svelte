<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  const mobile = new MediaQuery('(max-width: 912px)');
</script>

<script lang="ts">
  import { on } from 'svelte/events';
  import type { CatalogCard } from '#lib/api/types.ts';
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
  <CatalogPreviewOverlay
    {card}
    {mode}
    {href}
    selecting={Boolean(gameSelectionHref)}
    mobile={mobile.current}
    onClose={close}
  />
{/if}
