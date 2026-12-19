export function slidingIndicator(nav: HTMLElement, _active: string) {
  const indicator = document.createElement('span');
  indicator.className = 'tab-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  nav.append(indicator);

  function measure() {
    const item = nav.querySelector<HTMLElement>('.active');
    if (!item || !item.offsetWidth) {
      indicator.style.opacity = '0';
      return;
    }
    indicator.style.width = `${item.offsetWidth}px`;
    indicator.style.transform = `translateX(${item.offsetLeft}px)`;
    indicator.style.opacity = '1';
  }
  const observer = new ResizeObserver(measure);
  observer.observe(nav);
  for (const item of nav.querySelectorAll('a, button')) observer.observe(item);
  requestAnimationFrame(measure);
  return {
    update() {
      requestAnimationFrame(measure);
    },
    destroy() {
      observer.disconnect();
      indicator.remove();
    },
  };
}
