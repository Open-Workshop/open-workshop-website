// All measurements are in viewport pixels; CSS offsets are unscaled pixels.
export function scrollCatalog(
  header: HTMLElement,
  sidebar: HTMLElement,
  rail: HTMLElement,
  results: HTMLElement,
) {
  const siteHeader = document.querySelector<HTMLElement>('.site-header');
  if (!siteHeader) return () => {};
  const mainHeader = siteHeader;
  const catalogBody = rail.parentElement!;
  const footer = document.querySelector<HTMLElement>('.site-footer');

  let previousScroll = window.scrollY;
  let previousTop = sidebar.getBoundingClientRect().top;
  const root = document.documentElement;
  let zoom = Number(getComputedStyle(root).zoom) || 1;
  let upward = false;
  let frame = 0;

  function update() {
    frame = 0;
    const scroll = Math.max(0, Math.min(window.scrollY, root.scrollHeight - window.innerHeight));
    const delta = scroll - previousScroll;
    if (delta) upward = delta < 0;
    const top = mainHeader.getBoundingClientRect().bottom;
    const headerHeight = header.getBoundingClientRect().height;

    const scrollable = root.scrollHeight > window.innerHeight + 1;
    const visible =
      !scrollable || upward || scroll === 0 || Boolean(header.querySelector(':focus-visible'));
    const headerTop = visible ? top : top - headerHeight;
    const panel = sidebar.getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    const availableTop = visible ? top + headerHeight : top;
    // Measure the results, not the sidebar or the footer itself. A half screen
    // of overflow is enough to switch to the sliding footer.
    const longFeed =
      results.getBoundingClientRect().height + top + headerHeight >= window.innerHeight * 1.5 &&
      !!results.querySelector('.masonry, .catalog-table');
    const pinned = footer?.querySelector(':focus-visible, [aria-expanded="true"]');
    const showFooter = longFeed && (Boolean(pinned) || (scroll > 0 && !upward));
    const footerHeight = showFooter && footer ? footer.getBoundingClientRect().height : 0;
    const bottomTop = Math.min(availableTop, window.innerHeight - footerHeight - panel.height);
    // Resizing filters alone must never move them. After a shrink, scrolling
    // down holds the current offset until scrolling up uses the free space.
    let offset = previousTop;
    if (scroll === 0) offset = bounds.top;
    else if (delta > 0) offset = Math.min(previousTop, Math.max(bottomTop, previousTop - delta));
    else if (delta < 0) offset = Math.max(previousTop, Math.min(availableTop, previousTop - delta));
    previousTop = Math.min(bounds.bottom - panel.height, Math.max(bounds.top, offset));
    previousScroll = scroll;

    if (footer) {
      const state = longFeed ? (showFooter ? 'shown' : 'hidden') : undefined;
      // A freshly mounted long feed starts off screen without an exit animation.
      if (state !== footer.dataset.catalog) {
        footer.toggleAttribute('data-catalog-animated', !!state && !!footer.dataset.catalog);
        if (state) footer.dataset.catalog = state;
        else delete footer.dataset.catalog;
      }
      if (footerHeight)
        root.style.setProperty('--catalog-footer-space', `${footerHeight / zoom}px`);
      else root.style.removeProperty('--catalog-footer-space');
    }
    header.style.setProperty('--catalog-header-top', `${headerTop / zoom}px`);
    sidebar.style.setProperty('--filter-top', `${offset / zoom}px`);
    // Keep enough space for a shrunken panel to reach the current scroll position.
    // Release that space once the reader scrolls back up or changes the catalog.
    rail.style.minHeight = `${Math.max(0, Math.min(bounds.height, previousTop + panel.height - bounds.top)) / zoom}px`;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  const observer = new ResizeObserver(schedule);
  for (const element of [siteHeader, header, sidebar, rail, catalogBody, results])
    observer.observe(element);
  if (footer) {
    observer.observe(footer);
    footer.addEventListener('focusin', schedule);
    footer.addEventListener('focusout', schedule);
  }
  window.addEventListener('scroll', schedule, { passive: true });
  function resize() {
    zoom = Number(getComputedStyle(root).zoom) || 1;
    schedule();
  }
  window.addEventListener('resize', resize);
  header.addEventListener('focusin', schedule);
  header.addEventListener('focusout', schedule);
  update();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', resize);
    header.removeEventListener('focusin', schedule);
    header.removeEventListener('focusout', schedule);
    if (footer) {
      footer.removeEventListener('focusin', schedule);
      footer.removeEventListener('focusout', schedule);
      delete footer.dataset.catalog;
      delete footer.dataset.catalogAnimated;
      root.style.removeProperty('--catalog-footer-space');
    }
    rail.style.removeProperty('min-height');
  };
}
