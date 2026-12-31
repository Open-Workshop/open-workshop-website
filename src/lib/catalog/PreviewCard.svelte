<script module lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  const mobile = new MediaQuery('(max-width: 912px)');
</script>

<script lang="ts">
  import { canShowAdult } from '#lib/age.ts';
  import { page } from '$app/state';
  import AgeConfirmation from '#lib/ui/AgeConfirmation.svelte';
  import { invalidateAll } from '$app/navigation';
  import { on } from 'svelte/events';
  import type { CatalogCard } from '#lib/api/types.ts';
  import type { Hash } from './blurhash-client';
  import CatalogCardView from './CatalogCard.svelte';
  import CatalogPreviewOverlay from './CatalogPreviewOverlay.svelte';

  let {
    card,
    selected = $bindable(),
    mode = 'grid',
    parked = false,
    hash,
    gameSelectionHref,
  }: {
    card: CatalogCard;
    selected: CatalogCard | null;
    mode?: 'grid' | 'table';
    parked?: boolean;
    hash?: Hash;
    gameSelectionHref?: string;
  } = $props();

  const expanded = $derived(selected?.kind === card.kind && selected.id === card.id);
  const href = $derived(
    gameSelectionHref ??
      (card.kind === 'game' ? '/?kind=mod&game=' + card.id : '/' + card.kind + '/' + card.id),
  );
  let trigger: HTMLElement | undefined;
  let needsAge = $state(false);
  async function allowPreview() {
    await invalidateAll();
    needsAge = false;
    selected = card;
  }

  function toggle(target: HTMLElement) {
    trigger = target;
    if (!expanded && card.adult && !canShowAdult(page.data.indexPublic, card.visibility)) {
      selected = null;
      needsAge = true;
      return;
    }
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
  {parked}
  selecting={Boolean(gameSelectionHref)}
  onopen={toggle}
/>
{#if needsAge}
  <AgeConfirmation
    context="preview"
    modpack={card.kind === 'modpack'}
    onConfirm={allowPreview}
    onCancel={() => (needsAge = false)}
  />
{:else if expanded}
  <CatalogPreviewOverlay
    {card}
    {mode}
    {href}
    selecting={Boolean(gameSelectionHref)}
    mobile={mobile.current}
    onClose={close}
  />
{/if}
