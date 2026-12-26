<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { onMount, untrack, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  let {
    label,
    closeLabel,
    initiallyExpanded = false,
    onClose,
    children,
    footer,
  }: {
    label: string;
    closeLabel?: string;
    initiallyExpanded?: boolean;
    onClose: () => void;
    children: Snippet;
    footer?: Snippet<[() => void]>;
  } = $props();

  let dialog: HTMLDialogElement;
  const { t } = useLanguage();
  let content: HTMLElement;
  let controls: HTMLElement;
  let footerElement = $state<HTMLElement>();
  let height = $state(0);
  let expanded = $state(untrack(() => initiallyExpanded));
  let dragging = $state(false);
  let ready = $state(false);
  let closing = $state(false);
  let compactHeight = 0;
  let maximumHeight = 0;
  let zoom = 1;
  let pointer: number | null = null;
  let startY = 0;
  let startHeight = 0;
  let lastY = 0;
  let lastTime = 0;
  let velocity = 0;
  let moved = false;
  let closeTimer: ReturnType<typeof setTimeout>;

  function measure() {
    zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    maximumHeight = (viewport * 0.88) / zoom;
    const naturalHeight =
      controls.offsetHeight + content.offsetHeight + (footerElement?.offsetHeight ?? 0) + 2;
    compactHeight = Math.min(maximumHeight, naturalHeight, (viewport * 0.65) / zoom);
    if (!dragging && !closing) height = expanded ? maximumHeight : compactHeight;
  }

  function finishClose() {
    clearTimeout(closeTimer);
    dialog?.close();
    onClose();
  }

  function dismiss() {
    if (closing) return;
    closing = true;
    dragging = false;
    height = 0;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finishClose();
    else closeTimer = setTimeout(finishClose, 240);
  }

  function snap(value: boolean) {
    expanded = value;
    height = expanded ? maximumHeight : compactHeight;
  }

  function start(event: PointerEvent) {
    if (closing || pointer !== null || !event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    startY = lastY = event.clientY;
    startHeight = dialog.getBoundingClientRect().height / zoom;
    lastTime = event.timeStamp;
    velocity = 0;
    moved = false;
    height = startHeight;
    dragging = true;
    (event.currentTarget as HTMLElement).setPointerCapture(pointer);
  }

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    const distance = event.clientY - startY;
    if (Math.abs(distance) > 4) moved = true;
    const elapsed = event.timeStamp - lastTime;
    if (elapsed > 0) velocity = (event.clientY - lastY) / elapsed;
    lastY = event.clientY;
    lastTime = event.timeStamp;
    height = Math.max(0, Math.min(maximumHeight, startHeight - distance / zoom));
  }

  function end(event: PointerEvent, cancelled = false) {
    if (pointer !== event.pointerId) return;
    pointer = null;
    dragging = false;
    if (cancelled || !moved) {
      snap(expanded);
      return;
    }
    const recentVelocity = event.timeStamp - lastTime < 100 ? velocity / zoom : 0;
    const projectedHeight = height - recentVelocity * 130;
    if (projectedHeight < compactHeight * 0.52) dismiss();
    else snap(projectedHeight > (compactHeight + maximumHeight) / 2);
  }

  onMount(() => {
    dialog.showModal();
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(controls);
    observer.observe(content);
    if (footerElement) observer.observe(footerElement);
    window.addEventListener('resize', measure);
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', measure);
    const frame = requestAnimationFrame(() => (ready = true));
    return () => {
      clearTimeout(closeTimer);
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', measure);
      viewport?.removeEventListener('resize', measure);
    };
  });
</script>

<dialog
  class="sheet-dialog"
  class:dragging
  class:ready
  class:closing
  bind:this={dialog}
  aria-label={label}
  style:height={`${height}px`}
  oncancel={(event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    finishClose();
  }}
  onclick={(event) => {
    if (event.target === dialog) dismiss();
  }}
>
  <div class="sheet">
    <header class="sheet-controls" bind:this={controls}>
      <button
        class="sheet-grip"
        type="button"
        aria-label={expanded ? t('Свернуть панель') : t('Развернуть панель')}
        aria-expanded={expanded}
        onpointerdown={start}
        onpointermove={move}
        onpointerup={(event) => end(event)}
        onpointercancel={(event) => end(event, true)}
        onlostpointercapture={(event) => end(event, true)}
        onclick={(event) => {
          if (event.detail === 0 || !moved) snap(!expanded);
          moved = false;
        }}
      >
        <span></span>
      </button>
      <button
        class="sheet-close"
        type="button"
        aria-label={closeLabel ?? t('Закрыть')}
        onclick={dismiss}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="sheet-scroll">
      <div class="sheet-content" bind:this={content}>{@render children()}</div>
    </div>
    {#if footer}<footer class="sheet-footer" bind:this={footerElement}>
        {@render footer(dismiss)}
      </footer>{/if}
  </div>
</dialog>

<style>
  .sheet-dialog {
    position: fixed;
    inset: auto 0 0;
    width: 100%;
    max-width: none;
    max-height: none;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    overflow: hidden;
  }
  .sheet-dialog.ready:not(.dragging) {
    transition: height 220ms cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .sheet-dialog::backdrop {
    background: #0009;
    transition: background-color 220ms ease;
  }
  .sheet-dialog.closing::backdrop {
    background: transparent;
  }
  .sheet {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 15px 15px 0 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .sheet-controls {
    position: relative;
    flex: none;
    height: 40px;
    display: flex;
    justify-content: center;
  }
  .sheet-grip {
    width: 100%;
    height: 100%;
    border: 0;
    border-radius: 15px 15px 0 0;
    background: transparent;
    padding: 0;
    touch-action: none;
    cursor: grab;
    user-select: none;
  }
  .sheet-grip:hover:enabled {
    background: transparent;
  }
  .dragging .sheet-grip {
    cursor: grabbing;
  }
  .sheet-grip span {
    width: 45px;
    height: 6px;
    border-radius: 9px;
    background: var(--muted);
    pointer-events: none;
  }
  .sheet-close {
    position: absolute;
    right: 9px;
    top: 6px;
    width: 30px;
    height: 30px;
    padding: 0;
  }
  .sheet-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .sheet-content {
    display: grid;
    align-content: start;
    gap: 12px;
    padding: 0 14px 18px;
    overflow-anchor: none;
  }
  .sheet-footer {
    flex: none;
    padding: 10px 14px max(10px, env(safe-area-inset-bottom));
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
</style>
