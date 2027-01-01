import { browserText } from '#lib/i18n/messages.ts';
import { mount, unmount } from 'svelte';
import Icon from './Icon.svelte';
import PhotoSwipe from 'photoswipe';
import 'photoswipe/style.css';

export function createImageViewer() {
  let viewer: PhotoSwipe | undefined;
  const sizes = new Map<string, { width: number; height: number }>();
  function remember(event: Event) {
    const image = event.currentTarget as HTMLImageElement;
    if (image.naturalWidth && image.naturalHeight)
      sizes.set(image.getAttribute('src') ?? '', {
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
  }
  function open(urls: string[], index: number, label: string, onChange?: (index: number) => void) {
    if (viewer || !urls.length) return;
    const slides = urls.map((src) => ({
      src,
      alt: label,
      ...(sizes.get(src) ?? { width: 1600, height: 900 }),
    }));
    const host = document.createElement('div');
    host.style.zoom = String(1 / (Number(getComputedStyle(document.documentElement).zoom) || 1));
    document.body.append(host);
    const instance = new PhotoSwipe({
      appendToEl: host,
      dataSource: slides,
      index: Math.max(0, Math.min(index, slides.length - 1)),
      wheelToZoom: true,
      bgClickAction: 'close',
      tapAction: (_point, event) => {
        if (event.target instanceof Element && !event.target.closest('.pswp__img'))
          instance.close();
      },
      imageClickAction: 'zoom',
      doubleTapAction: 'zoom',
      clickToCloseNonZoomable: false,
      bgOpacity: 0.97,
      showHideAnimationType: 'fade',
      padding: { top: 52, bottom: 24, left: 16, right: 16 },
      initialZoomLevel: (level) => level.fit,
      secondaryZoomLevel: (level) => Math.max(1, level.initial * 2),
      maxZoomLevel: (level) => Math.max(3, level.initial * 4),
      closeSVG: '',
      arrowPrevSVG: '',
      arrowNextSVG: '',
      zoomSVG: '',
      closeTitle: browserText('Закрыть'),
      zoomTitle: browserText('Увеличить или уменьшить'),
      arrowPrevTitle: browserText('Предыдущее изображение'),
      arrowNextTitle: browserText('Следующее изображение'),
      errorMsg: browserText('Не удалось загрузить изображение'),
    });
    const buttons: Record<string, string> = {
      arrowPrev: 'photo-prev',
      arrowNext: 'photo-next',
      close: 'close',
      zoom: 'zoom-in',
    };
    instance.addFilter('uiElement', (element, data) => {
      const name = data.name && buttons[data.name];
      if (name) {
        const icon = mount(Icon, {
          target: element,
          props: { name, size: name.startsWith('photo-') ? 32 : 24 },
        });
        instance.on('destroy', () => {
          void unmount(icon);
        });
      }
      return element;
    });
    viewer = instance;
    instance.on('change', () => onChange?.(instance.currIndex));
    instance.on('loadComplete', ({ content, isError }) => {
      const image = content.element;
      if (isError || !(image instanceof HTMLImageElement) || !image.naturalWidth) return;
      const slide = slides[content.index];
      const size = { width: image.naturalWidth, height: image.naturalHeight };
      sizes.set(slide.src, size);
      if (slide.width === size.width && slide.height === size.height) return;
      Object.assign(slide, size);
      requestAnimationFrame(() => {
        if (viewer === instance) instance.refreshSlideContent(content.index);
      });
    });
    instance.on('destroy', () => {
      document.documentElement.classList.remove('image-viewer-open');
      viewer = undefined;
      host.remove();
    });
    document.documentElement.classList.add('image-viewer-open');
    instance.init();
  }
  return { remember, open, destroy: () => viewer?.destroy(), clear: () => sizes.clear() };
}
