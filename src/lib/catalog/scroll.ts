// All measurements are in viewport pixels; CSS offsets are unscaled pixels.
export function scrollCatalog(header: HTMLElement, sidebar: HTMLElement, rail: HTMLElement) {
  const siteHeader = document.querySelector<HTMLElement>('.site-header');
  if (!siteHeader) return () => {};
  const mainHeader = siteHeader;

  let previousScroll = window.scrollY;
  let previousTop = sidebar.getBoundingClientRect().top;
  const root = document.documentElement;
  let zoom = Number(getComputedStyle(root).zoom) || 1;
  let upward = false;
  let frame = 0;

  function update() {
    frame = 0;
    const scroll = Math.max(0, window.scrollY);
    const delta = scroll - previousScroll;
    if (delta) upward = delta < 0;
    const top = mainHeader.getBoundingClientRect().bottom;
    const headerHeight = header.getBoundingClientRect().height;

    const visible = upward || scroll === 0 || Boolean(header.querySelector(':focus-visible'));
    const headerTop = visible ? top : top - headerHeight;
    const panel = sidebar.getBoundingClientRect();
    const bounds = rail.getBoundingClientRect();
    const availableTop = visible ? top + headerHeight : top;
    const bottomTop = Math.min(availableTop, window.innerHeight - panel.height);
    // Resizing filters alone must never move them. After a shrink, scrolling
    // down holds the current offset until scrolling up uses the free space.
    let offset = previousTop;
    if (delta > 0) offset = Math.min(previousTop, Math.max(bottomTop, previousTop - delta));
    if (delta < 0) offset = Math.max(previousTop, Math.min(availableTop, previousTop - delta));
    previousTop = Math.min(bounds.bottom - panel.height, Math.max(bounds.top, offset));
    previousScroll = scroll;

    header.style.setProperty('--catalog-header-top', `${headerTop / zoom}px`);
    sidebar.style.setProperty('--filter-top', `${offset / zoom}px`);
    // Keep the current viewport reachable even when the sidebar was the tallest column.
    rail.style.minHeight = `${Math.min(bounds.height, Math.max(0, window.innerHeight - bounds.top)) / zoom}px`;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  const observer = new ResizeObserver(schedule);
  for (const element of [siteHeader, header, sidebar, rail]) observer.observe(element);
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
    rail.style.removeProperty('min-height');
  };
}
