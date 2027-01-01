<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { placePopup } from './anchored-popup';
  import { tick } from 'svelte';
  let {
    label,
    options,
    value,
    onchange,
    disabled = false,
    content,
  }: {
    label: string;
    options: { label: string; value: string; divider?: boolean }[];
    value: string;
    onchange: (value: string) => void;
    disabled?: boolean;
    content?: Snippet<[value: string, option: boolean]>;
  } = $props();
  let open = $state(false);
  let anchor = $state<HTMLButtonElement>(null!);
  let box = $state<HTMLDivElement>(null!);

  function close() {
    open = false;
  }
  async function toggle() {
    open = !open;
    await tick();
    if (open) {
      const current = box?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      current?.focus({ preventScroll: true });
      current?.scrollIntoView({ block: 'nearest' });
    }
  }
  function focus(delta: number) {
    const buttons = Array.from(box.querySelectorAll<HTMLButtonElement>('[role=option]'));
    buttons[
      (buttons.indexOf(document.activeElement as HTMLButtonElement) + delta + buttons.length) %
        buttons.length
    ]?.focus();
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (open && !anchor.contains(e.target as Node) && !box.contains(e.target as Node)) close();
  }}
/>
<div
  class="menu-field"
  class:custom={!!content}
  onfocusout={(e) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close();
  }}
>
  <button
    class="toggle"
    type="button"
    bind:this={anchor}
    {disabled}
    aria-label={label}
    aria-haspopup="listbox"
    aria-expanded={open}
    onclick={toggle}
  >
    {#if content}{@render content(value, false)}{:else}{options.find((o) => o.value === value)
        ?.label}{/if}
    <Icon name="expand" size={15} active={open} />
  </button>
  {#if open}
    <div
      class="options"
      bind:this={box}
      role="listbox"
      aria-label={label}
      popover="manual"
      use:placePopup={{ input: anchor, close, minWidth: 210 }}
    >
      {#each options as option}
        {#if option.divider}<hr />{/if}
        <button
          type="button"
          role="option"
          aria-selected={value === option.value}
          onkeydown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              anchor.focus();
              close();
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              focus(e.key === 'ArrowDown' ? 1 : -1);
            }
          }}
          onclick={() => {
            anchor.focus();
            close();
            onchange(option.value);
          }}
        >
          {#if content}{@render content(option.value, true)}{:else}{option.label}{/if}
          {#if value === option.value}<Icon name="check" size={16} />{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  button {
    width: 100%;
    justify-content: space-between;
    font-size: 14px;
    padding: 7px 9px;
    text-align: left;
    background: transparent;
  }
  .custom {
    min-width: 0;
  }
  .custom .toggle {
    padding: 10px 13px;
    font-size: inherit;
    gap: 12px;
    background: var(--surface);
  }
  .custom .toggle:hover,
  .options button:hover {
    background: var(--control);
  }
  .custom .options button {
    padding: 9px;
    gap: 8px;
  }
  .toggle[aria-expanded='true'] {
    border-color: var(--link);
  }
  .options {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 4px;
    border: 1px solid #494b55;
    border-radius: 5px;
    color: var(--text);
    background: var(--card);
    overflow: auto;
    box-shadow: 0 6px 16px #0005;
  }
  .options button {
    border: 0;
    min-height: 34px;
  }
  .custom .options button[aria-selected='false'] {
    padding-right: 33px;
  }
  .options button[aria-selected='true'] {
    background: #243244;
    color: var(--link);
  }
  .options button:focus-visible {
    outline-offset: -2px;
  }
  hr {
    margin: 4px 7px;
    border: 0;
    border-top: 1px solid var(--border);
  }
</style>
