const media = 'img,video';

function key(el: Element) {
  return JSON.stringify([
    el.tagName,
    el.getAttribute('src'),
    ...Array.from(el.querySelectorAll('source'), (s) => s.getAttribute('src')),
  ]);
}

// Only pass HTML from the server renderer or the restricted stream preview.
// Match repeated URLs in document order. Never attach a second copy of a resource.
export function updateDescription(root: HTMLElement, html: string, partial: boolean) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const next = template.content;

  // Keep the completed prefix in place as the last paragraph grows.
  let cursor = root.firstChild;
  while (cursor && next.firstChild && cursor.isEqualNode(next.firstChild)) {
    cursor = cursor.nextSibling;
    next.firstChild.remove();
  }
  if (!cursor && !next.firstChild) return;

  const old: ChildNode[] = [];
  const resources = new Map<string, Element[]>();
  for (let child = cursor; child; child = child.nextSibling) {
    old.push(child);
    if (!(child instanceof Element)) continue;
    for (const el of child.matches(media) ? [child] : child.querySelectorAll(media)) {
      const id = key(el);
      const group = resources.get(id) ?? [];
      group.push(el);
      resources.set(id, group);
    }
  }

  const moves = new Map<Comment, Element>();
  const moved = new Set<Element>();
  for (const el of next.querySelectorAll(media)) {
    const existing = resources.get(key(el))?.shift();
    if (!existing) continue;
    const slot = document.createComment('');
    el.replaceWith(slot);
    moves.set(slot, existing);
    moved.add(existing);
  }
  root.insertBefore(next, cursor);
  for (const [slot, el] of moves) {
    const parent = slot.parentElement!;
    el.removeAttribute('hidden');
    if (parent.moveBefore) parent.moveBefore(el, slot);
    else {
      const playing = el instanceof HTMLVideoElement && !el.paused;
      parent.insertBefore(el, slot);
      if (playing) void el.play().catch(() => {});
    }
    slot.remove();
  }
  for (const node of old) {
    if (node instanceof Element && moved.has(node)) continue;
    // The stream may not have reached the next banner yet. Keep it connected.
    if (
      partial &&
      node instanceof HTMLElement &&
      (node.matches(media) || node.querySelector(media))
    ) {
      node.hidden = true;
    } else node.remove();
  }
}

export function keepScroll(node: HTMLElement) {
  const x = window.scrollX,
    y = window.scrollY;
  const offsets = new Map<HTMLElement, number>();
  for (
    let el: HTMLElement | null = node;
    el && el !== document.documentElement;
    el = el.parentElement
  ) {
    if (el.scrollTop || el === node) offsets.set(el, el.scrollTop);
  }
  return () => {
    if (!node.isConnected) return;
    for (const [el, top] of offsets) el.scrollTop = top;
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
  };
}
