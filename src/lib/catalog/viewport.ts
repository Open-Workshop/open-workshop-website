import { SvelteMap } from 'svelte/reactivity';

// Keep the article in the layout. A single spacer above a masonry grid would
// lose the independent height of every column when scrolling back up.
export function catalogViewport() {
  const parked = new SvelteMap<number, string>();
  let visibility: IntersectionObserver | undefined;
  let sizes: ResizeObserver | undefined;

  function resize(entries: ResizeObserverEntry[]) {
    // Read the whole batch before writing spans. offsetHeight is in unzoomed
    // CSS pixels, matching the 5px grid tracks and the original rounding.
    const heights = entries.map(({ target }) => (target as HTMLElement).offsetHeight);
    entries.forEach(({ target }, index) => {
      const card = target as HTMLElement;
      const span = 'span ' + Math.ceil((heights[index] + 9) / 5);
      if (heights[index] && card.style.gridRowEnd !== span) card.style.gridRowEnd = span;
    });
  }

  function masonry(node: HTMLElement) {
    sizes ??= new ResizeObserver(resize);
    sizes.observe(node, { box: 'border-box' });
    return { destroy: () => sizes?.unobserve(node) };
  }

  function intersect(entries: IntersectionObserverEntry[]) {
    const returning: HTMLElement[] = [];
    for (const { target, isIntersecting } of entries) {
      const node = target as HTMLElement;
      if (!node.isConnected) continue;
      const id = Number(node.dataset.cardId);
      if (isIntersecting || node.matches(':focus-within, .selected')) {
        if (parked.has(id)) returning.push(node);
      } else if (!parked.has(id)) {
        // Preserve fractional CSS heights (the site uses CSS zoom). Rounding
        // each table row to an integer would move the viewport on long feeds.
        const height = getComputedStyle(node).height;
        if (parseFloat(height) > 0) parked.set(id, height);
      }
    }
    // Finish all layout reads before changing styles on returning cards.
    for (const node of returning) restore(node);
  }

  function restore(node: HTMLElement) {
    const id = Number(node.dataset.cardId);
    const height = parked.get(id);
    if (!height) return;
    node.style.setProperty('--restoring-height', height);
    node.dataset.restored = '';
    parked.delete(id);
  }

  // Keep the real links in tab order and wake them even on a focus jump.
  function focusCard(event: FocusEvent) {
    const card = (event.target as Element).closest<HTMLElement>('article[data-card-id]');
    if (card) restore(card);
  }

  function observe(node: HTMLElement) {
    if (!window.IntersectionObserver) return;
    visibility ??= new IntersectionObserver(intersect, {
      root: node.closest('.feed'),
      rootMargin: '1200px 0px',
    });
    const id = Number(node.dataset.cardId);
    visibility.observe(node);
    return {
      destroy() {
        visibility?.unobserve(node);
        parked.delete(id);
      },
    };
  }

  return { parked, observe, masonry, focusCard };
}
