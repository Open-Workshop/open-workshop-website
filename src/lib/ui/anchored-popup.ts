export function placePopup(
  node: HTMLElement,
  {
    input,
    close,
    minWidth = 340,
  }: { input: HTMLInputElement | HTMLButtonElement; close: () => void; minWidth?: number },
) {
  node.showPopover();
  const dialog = input.closest('dialog');
  const header = document.querySelector('.catalog-header');
  const siteHeader = document.querySelector('.site-header');
  const viewport = window.visualViewport;
  let frame = 0;
  function measure() {
    frame = 0;
    const rect = input.getBoundingClientRect();
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const gap = 6;
    const margin = 8;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
    const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
    const topBoundary =
      Math.max(
        viewportTop,
        dialog?.getBoundingClientRect().top ?? siteHeader?.getBoundingClientRect().bottom ?? 0,
        dialog ? 0 : (header?.getBoundingClientRect().bottom ?? 0),
      ) + margin;
    const bottomBoundary =
      Math.min(viewportBottom, dialog?.getBoundingClientRect().bottom ?? viewportBottom) - margin;
    const topSpace = rect.top - gap - topBoundary;
    const bottomSpace = bottomBoundary - rect.bottom - gap;
    if (rect.bottom <= topBoundary || rect.top >= bottomBoundary) {
      close();
      return;
    }
    const above = topSpace > bottomSpace;
    const width = Math.min(
      Math.max(rect.width, minWidth * zoom),
      viewportRight - viewportLeft - 2 * margin,
    );
    node.style.width = `${width / zoom}px`;
    node.style.left = `${Math.max(viewportLeft + margin, Math.min(rect.left, viewportRight - width - margin)) / zoom}px`;
    node.style.top = above ? 'auto' : `${(rect.bottom + gap) / zoom}px`;
    node.style.bottom = above ? `${(window.innerHeight - rect.top + gap) / zoom}px` : 'auto';
    node.style.maxHeight = `${Math.min(380, Math.max(0, (above ? topSpace : bottomSpace) / zoom))}px`;
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }
  measure();
  const observer = new ResizeObserver(schedule);
  observer.observe(input);
  if (header) observer.observe(header);
  if (dialog) observer.observe(dialog);
  // Measure after the sticky sidebar has applied its scroll offset.
  window.addEventListener('scroll', schedule, { passive: true });
  dialog?.addEventListener('scroll', schedule, { capture: true, passive: true });
  header?.addEventListener('transitionend', schedule);
  window.addEventListener('resize', schedule);
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  return {
    destroy() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      dialog?.removeEventListener('scroll', schedule, true);
      header?.removeEventListener('transitionend', schedule);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
    },
  };
}
