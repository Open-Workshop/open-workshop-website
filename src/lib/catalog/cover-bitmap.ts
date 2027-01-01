// The storage service encodes uploaded covers as static WebP. Leave other
// origins and formats to the browser so animated images keep playing.
export function isStorageCover(src: string, storage: string | undefined) {
  if (
    typeof window === 'undefined' ||
    !storage ||
    !URL.canParse?.(src) ||
    !window.createImageBitmap ||
    !window.ResizeObserver ||
    !window.ResizeObserverEntry ||
    !('devicePixelContentBoxSize' in ResizeObserverEntry.prototype)
  )
    return false;
  const url = new URL(src);
  return url.origin === new URL(storage).origin && url.pathname.endsWith('.webp');
}

const callbacks = new WeakMap<Element, () => void>();
let observer: ResizeObserver | undefined;

// createImageBitmap can do synchronous work before returning its promise.
// Spread bursts of loaded covers across frames and skip cards that left the grid.
const pending = new Set<() => void>();
let scheduled = false;
function paintFrame() {
  const deadline = performance.now() + 4;
  for (const paint of pending) {
    pending.delete(paint);
    paint();
    if (performance.now() >= deadline) break;
  }
  scheduled = pending.size > 0;
  if (scheduled) requestAnimationFrame(paintFrame);
}

export type CoverState = 'native' | 'pending' | 'ready';

// Keep the img for layout and native interactions. Paint only a display-sized
// bitmap, so scrolling through a long grid doesn't fill the GPU cache with
// full-resolution covers.
export function renderCover(
  image: HTMLImageElement,
  canvas: HTMLCanvasElement,
  show: (state: CoverState) => void,
) {
  const context = canvas.getContext('bitmaprenderer');
  if (!context) return;

  let version = 0;
  let width = 0;
  let height = 0;
  function release() {
    pending.delete(paint);
    version++;
    width = 0;
    canvas.width = 0;
    show('native');
  }
  const resize = () => {
    // Measure after layout. The rect includes CSS zoom, but not the screen's
    // pixel ratio (which can differ from the observer's reported scale).
    const box = image.getBoundingClientRect();
    if (!box.width || !box.height) return release();
    const scale = Math.min(
      (box.width * devicePixelRatio) / image.naturalWidth,
      (box.height * devicePixelRatio) / image.naturalHeight,
    );
    if (scale >= 1) return release();
    const nextWidth = Math.max(1, Math.round(image.naturalWidth * scale));
    const nextHeight = Math.max(1, Math.round(image.naturalHeight * scale));
    if (width === nextWidth && height === nextHeight) return;
    version++;
    width = nextWidth;
    height = nextHeight;
    pending.add(paint);
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(paintFrame);
    }
  };
  const paint = async () => {
    const current = version;
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(image, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'medium',
      });
      if (current !== version) return;
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      context.transferFromImageBitmap(bitmap);
      show('ready');
    } catch {
      if (current === version) release();
    } finally {
      bitmap?.close();
    }
  };

  observer ??= new ResizeObserver((entries) => {
    for (const { target } of entries) callbacks.get(target)?.();
  });
  try {
    observer.observe(image, { box: 'device-pixel-content-box' });
  } catch {
    return;
  }
  show('pending');
  callbacks.set(image, resize);
  canvas.addEventListener('contextlost', release);
  return () => {
    observer?.unobserve(image);
    callbacks.delete(image);
    canvas.removeEventListener('contextlost', release);
    release();
  };
}
