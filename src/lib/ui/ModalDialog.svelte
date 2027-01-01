<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import type { HTMLDialogAttributes } from 'svelte/elements';

  let {
    element = $bindable(),
    autoOpen = true,
    busy = false,
    onShow,
    onDismiss,
    children,
    ...attrs
  }: Omit<
    HTMLDialogAttributes,
    'children' | 'oncancel' | 'onclick' | 'onpointerdown' | 'onpointerup' | 'onpointercancel'
  > & {
    element?: HTMLDialogElement;
    autoOpen?: boolean;
    busy?: boolean;
    onShow?: () => void;
    onDismiss?: () => void;
    children: Snippet;
  } = $props();

  let backdropPointer: number | undefined;
  let backdropClick = false;

  function outside(event: MouseEvent) {
    if (event.target !== element || !element) return false;
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return (
      event.clientX < left ||
      event.clientX >= right ||
      event.clientY < top ||
      event.clientY >= bottom
    );
  }

  function dismiss() {
    if (busy) return;
    if (onDismiss) onDismiss();
    else element?.close();
  }

  onMount(() => {
    const dialog = element;
    if (autoOpen && dialog && !dialog.open) {
      dialog.showModal();
      onShow?.();
    }
    return () => dialog?.close();
  });
</script>

<dialog
  bind:this={element}
  {...attrs}
  oncancel={(event) => {
    event.preventDefault();
    dismiss();
  }}
  onpointerdown={(event) => {
    backdropClick = false;
    backdropPointer =
      event.isPrimary && event.button === 0 && outside(event) ? event.pointerId : undefined;
  }}
  onpointerup={(event) => {
    backdropClick = event.pointerId === backdropPointer && outside(event);
    backdropPointer = undefined;
  }}
  onpointercancel={() => {
    backdropClick = false;
    backdropPointer = undefined;
  }}
  onclick={(event) => {
    const clickedBackdrop = backdropClick && event.detail > 0 && outside(event);
    backdropClick = false;
    if (clickedBackdrop) dismiss();
  }}
>
  {@render children()}
</dialog>

<style>
  dialog:where(.build-modal, .rule-dialog, .files-dialog) {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    max-height: calc(var(--ui-viewport-height) * 0.93);
    max-width: calc(100vw / var(--ui-scale) - 24px);
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    background: #000a;
  }
</style>
