<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    title,
    description,
    actions,
    filters,
    compact = false,
    status,
  }: {
    title: string;
    description: string;
    actions: Snippet;
    filters?: Snippet;
    compact?: boolean;
    status?: number;
  } = $props();
</script>

<div class="message" class:compact>
  <h1>
    {#if status}<span>{status} · </span>{/if}{title}
  </h1>
  <p>{description}</p>
  {@render filters?.()}
  <div class="actions">{@render actions()}</div>
</div>

<style>
  .message {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    text-align: center;
    overflow-wrap: anywhere;
    margin: 10px auto 0;
    padding-inline: 16px;
    max-width: 660px;
  }
  h1 {
    font-size: clamp(25px, 3cqw, 35px);
  }
  h1 span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  p {
    color: #b6bbc5;
    font-size: 16px;
    margin-top: 8px;
  }
  .compact h1 {
    font-size: clamp(23px, 3cqw, 29px);
  }
  .compact p {
    font-size: 15px;
  }
  .actions {
    margin-top: 24px;
    display: flex;
    gap: 10px;
    justify-content: center;
    flex-wrap: wrap;
    max-width: 100%;
  }
  .compact .actions {
    margin-top: 18px;
  }
  .actions :global(a),
  .actions :global(button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 8px 18px;
    min-height: 40px;
    border-radius: 5px;
    line-height: 1.35;
    font-size: 15px;
  }
  .actions :global(a:not(.primary)),
  .actions :global(button:not(.primary)) {
    background: var(--surface);
    border: 1px solid #3b3e44;
    color: var(--link);
  }
  .actions :global(a:not(.primary):hover),
  .actions :global(button:not(.primary):hover) {
    color: var(--link-hover);
    background: var(--control);
  }
  .actions :global(a:active) {
    filter: brightness(0.9);
  }
  @container (max-width: 500px) {
    .actions {
      width: min(100%, 360px);
      flex-direction: column;
    }
    .message {
      margin-top: 12px;
    }
    .compact {
      margin-top: 6px;
      padding-inline: 6px;
    }
    .compact p {
      font-size: 14px;
    }
    p {
      font-size: 15px;
    }
  }
</style>
