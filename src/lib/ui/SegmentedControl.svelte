<script lang="ts" generics="T extends string | boolean">
  let {
    label,
    options,
    value,
    onchange,
    disabled = false,
    stretch = false,
  }: {
    label: string;
    options: { value: T; label: string; count?: number; title?: string }[];
    value: T;
    onchange: (value: T) => void;
    disabled?: boolean;
    stretch?: boolean;
  } = $props();
</script>

<div class="segments" class:stretch role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={value === option.value}
      title={option.title}
      {disabled}
      onclick={() => onchange(option.value)}
    >
      {option.label}
      {#if option.count !== undefined}<span>{option.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .segments {
    display: flex;
    min-width: 0;
  }
  button {
    border-radius: 0;
    font-size: 13px;
    padding: 6px 9px;
    color: var(--secondary);
    gap: 6px;
  }
  button + button {
    margin-left: -1px;
  }
  button:first-child {
    border-radius: 4px 0 0 4px;
  }
  button:last-child {
    border-radius: 0 4px 4px 0;
  }
  button:focus-visible {
    z-index: 1;
  }
  button[aria-pressed='true'] {
    background: var(--control);
    color: var(--text);
    font-weight: bold;
  }
  span {
    color: var(--muted);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  button[aria-pressed='true'] span {
    color: var(--link);
  }
  .stretch {
    container-type: inline-size;
  }
  .stretch button {
    flex: 1 0 auto;
    padding-inline: 5px;
  }
  @container (max-width: 320px) {
    .stretch button {
      font-size: 12px;
      gap: 4px;
      padding-inline: 3px;
    }
  }
</style>
