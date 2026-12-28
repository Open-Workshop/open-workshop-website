// Coordinates are in local CSS pixels relative to the centre of the viewport.
export type Point = { x: number; y: number };
export type View = Point & { scale: number };

export function fitView(width: number, height: number, w: number, h: number): View {
  const scale = width && height ? Math.min(1, width / w, height / h) : 1;
  return { x: (-w * scale) / 2, y: (-h * scale) / 2, scale };
}

// Keep the world point under the cursor (or previous pinch centre) at the new anchor.
export function transformView(view: View, scale: number, from: Point, to = from): View {
  const ratio = scale / view.scale;
  return { x: to.x + (view.x - from.x) * ratio, y: to.y + (view.y - from.y) * ratio, scale };
}

type Navigation = {
  move: (factor: number, from: Point, to?: Point) => void;
  fit: () => void;
  reset: () => void;
  focus: () => void;
};

const origin = { x: 0, y: 0 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function gesture(points: Map<number, Point>) {
  const [a, b] = points.values();
  return b
    ? { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, span: Math.max(1, distance(a, b)) }
    : { center: a, span: 1 };
}

export function canvasGestures(board: HTMLElement, nav: Navigation) {
  const pointers = new Map<number, Point>();
  let moved = false;
  let space = false;
  // Account for site-wide CSS zoom, including when entering full screen.
  function local(event: MouseEvent) {
    const rect = board.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width - 0.5) * board.offsetWidth,
      y: ((event.clientY - rect.top) / rect.height - 0.5) * board.offsetHeight,
    };
  }
  function down(event: PointerEvent) {
    if (event.button !== 0 && event.button !== 1) return;
    if (pointers.size >= 2) return;
    const node = (event.target as Element).closest('button:enabled');
    if (!pointers.size) moved = space || event.button === 1;
    else moved = true;
    if (!node || moved) {
      event.preventDefault();
      board.focus({ preventScroll: true });
    }
    // A stationary press on a card should still produce its native click.
    (node ?? board).setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, local(event));
    if (moved || !node) board.classList.add('panning');
  }
  function drag(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture(pointers);
    const point = local(event);
    if (!moved && distance(before.center, point) < 4) return;
    moved = true;
    board.classList.add('panning');
    pointers.set(event.pointerId, point);
    const after = gesture(pointers);
    nav.move(after.span / before.span, before.center, after.center);
  }
  function end(event: PointerEvent) {
    pointers.delete(event.pointerId);
    if (!pointers.size) board.classList.remove('panning');
  }
  function click(event: MouseEvent) {
    if (moved && event.detail) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  let lastHorizontal = -Infinity;
  function wheel(event: WheelEvent) {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? board.clientHeight : 1;
    const dx = event.deltaX * unit,
      dy = event.deltaY * unit;
    const pinch = event.ctrlKey || event.metaKey;
    // A diagonal two-finger scroll may include vertical-only events.
    if (dx && !pinch) lastHorizontal = event.timeStamp;
    if (!pinch && (event.shiftKey || event.timeStamp - lastHorizontal < 160)) {
      const rect = board.getBoundingClientRect();
      nav.move(1, origin, {
        x: (-(dx || (event.shiftKey ? dy : 0)) * board.offsetWidth) / rect.width,
        y: event.shiftKey && !dx ? 0 : (-dy * board.offsetHeight) / rect.height,
      });
    } else {
      const rate = pinch && !event.deltaMode ? 0.01 : 0.002;
      nav.move(Math.exp(-Math.max(-0.5, Math.min(0.5, dy * rate))), local(event));
    }
  }
  function keydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      target.isContentEditable ||
      target.matches('input, textarea, select, [role="textbox"]')
    )
      return;
    if (!board.contains(target) && !board.matches(':hover')) return;
    if (event.code === 'Space') {
      // Preserve keyboard activation of a focused button.
      if (target.matches('button:focus-visible, a:focus-visible')) return;
      space = true;
      board.classList.add('hand');
      event.preventDefault();
      return;
    }
    const step = event.shiftKey ? 180 : 60;
    switch (event.key) {
      case 'ArrowLeft':
        nav.move(1, origin, { x: step, y: 0 });
        break;
      case 'ArrowRight':
        nav.move(1, origin, { x: -step, y: 0 });
        break;
      case 'ArrowUp':
        nav.move(1, origin, { x: 0, y: step });
        break;
      case 'ArrowDown':
        nav.move(1, origin, { x: 0, y: -step });
        break;
      case '+':
      case '=':
        nav.move(1.25, origin);
        break;
      case '-':
        nav.move(1 / 1.25, origin);
        break;
      case '0':
        nav.reset();
        break;
      case 'Home':
        nav.fit();
        break;
      default:
        if (event.shiftKey && event.code === 'Digit1') nav.fit();
        else if (event.shiftKey && event.code === 'Digit2') nav.focus();
        else return;
    }
    event.preventDefault();
  }
  function releaseSpace() {
    space = false;
    board.classList.remove('hand');
  }
  function cancel() {
    pointers.clear();
    board.classList.remove('panning');
    releaseSpace();
  }
  const controller = new AbortController();
  const { signal } = controller;
  board.addEventListener('dragstart', (e) => e.preventDefault(), { signal });
  board.addEventListener('pointerdown', down, { signal });
  board.addEventListener('pointermove', drag, { signal });
  board.addEventListener('pointerup', end, { signal });
  board.addEventListener('pointercancel', end, { signal });
  board.addEventListener('lostpointercapture', end, { signal });
  board.addEventListener('click', click, { capture: true, signal });
  board.addEventListener('wheel', wheel, { passive: false, signal });
  window.addEventListener('keydown', keydown, { signal });
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') releaseSpace();
    },
    { signal },
  );
  window.addEventListener('blur', cancel, { signal });
  return { destroy: () => controller.abort() };
}
