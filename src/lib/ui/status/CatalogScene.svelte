<script lang="ts">
  import Lens from './Lens.svelte';
  import SceneCard from './SceneCard.svelte';
  let { searching }: { searching: boolean } = $props();
  const id = $props.id();
</script>

{#snippet placeholder()}
  <svg viewBox="0 0 156 122" class="placeholder">
    <rect
      x=".5"
      y=".5"
      width="155"
      height="121"
      rx="7"
      stroke="#51729b"
      stroke-dasharray="6 5"
      fill="#191e26"
    />
    <rect x="9" y="9" width="138" height="76" rx="3" fill="#202b39" />
    <rect x="10" y="95" width="94" height="5" rx="2" fill="#36475b" />
    <rect x="10" y="107" width="53" height="4" rx="2" fill="#2b3a4b" />
  </svg>
{/snippet}

<div class="scene" aria-hidden="true">
  {#each ['left', 'right'] as side}
    <div class="wing" class:right={side === 'right'} class:result={searching}>
      {#if searching}
        <SceneCard cover={side === 'left' ? 'framework' : 'alien-races'} />
      {:else}
        {@render placeholder()}
      {/if}
    </div>
  {/each}
  <div class="slot">{@render placeholder()}</div>
  {#if searching}
    <div class="lens"><Lens /></div>
  {:else}
    <svg class="box" viewBox="0 0 92 92">
      <defs>
        <linearGradient id={id + '-front'} x2="0" y2="1">
          <stop stop-color="#87baf5" /><stop offset="1" stop-color="#497bb9" />
        </linearGradient>
        <linearGradient id={id + '-side'} x2="0" y2="1">
          <stop stop-color="#629ade" /><stop offset="1" stop-color="#38629b" />
        </linearGradient>
      </defs>
      <path fill="#bddfff" d="M0 24 46 0 92 24 46 48Z" />
      <path fill={'url(#' + id + '-front)'} d="M0 24 46 48V91L0 66Z" />
      <path fill={'url(#' + id + '-side)'} d="M46 48 92 24V66L46 91Z" />
      <path fill="#dcebff" opacity=".82" d="M22 13 32 8 78 32V54L68 60V37Z" />
    </svg>
  {/if}
</div>

<style>
  .scene {
    display: grid;
    place-items: center;
    position: relative;
    isolation: isolate;
    font-size: clamp(58px, min(14cqw, 12vh - 8px), 92px);
    height: 2.26em;
    --shift: 2.01em;
    --card: 1.54em;
  }
  .scene::before {
    content: '';
    position: absolute;
    width: 6.24em;
    height: 3.3em;
    background: radial-gradient(ellipse closest-side, #1f395996, #1826384a 60%, transparent);
  }
  .wing,
  .slot,
  .lens,
  .box {
    position: absolute;
  }
  .placeholder {
    display: block;
    width: 1.56em;
  }
  .slot {
    filter: drop-shadow(0 0.08em 0.26em #0005);
  }
  .wing {
    --side: 1;
    --angle: 11deg;
    --offset: 0.97em;
    --travel: 0.87em;
    opacity: 0.49;
    margin-top: 0.12em;
    translate: calc(-1 * var(--side) * var(--offset));
    rotate: calc(var(--angle) * var(--side));
  }
  .right {
    --side: -1;
  }
  .result {
    --angle: 5deg;
    --offset: var(--shift);
    --travel: 0.56em;
    width: var(--card);
    aspect-ratio: 5/4;
    margin: 0;
    opacity: 0.45;
    mask-image: linear-gradient(to right, transparent, #000b);
  }
  .result.right {
    mask-image: linear-gradient(to left, transparent, #000b);
  }
  .lens {
    width: 0.94em;
    margin: 0.05em 0 0 0.32em;
  }
  .box {
    width: 0.92em;
    margin-top: -0.06em;
    filter: drop-shadow(0 0.08em 0.16em #0005);
  }
  @container (max-width:500px) {
    .scene {
      font-size: clamp(56px, 20cqw, 78px);
      --shift: 2.38em;
      --card: 2.4em;
      height: 2.22em;
    }
    .result {
      --travel: 0.4em;
    }
    .lens {
      width: 1em;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .slot {
      animation: float 0.96s var(--status-scene-delay) ease-in-out backwards;
    }
    .wing {
      animation: fan 0.95s var(--status-scene-delay) ease-in-out backwards;
    }
    .result {
      animation:
        fan 0.99s var(--status-scene-delay) ease-in-out backwards,
        fade 0.85s var(--status-scene-delay) ease-in-out backwards;
    }
    .box {
      animation: land 0.96s var(--status-scene-delay) ease-in-out backwards;
    }
  }
  @keyframes float {
    from {
      translate: 0 0.09em;
    }
    72% {
      translate: 0 -0.03em;
    }
  }
  @keyframes fan {
    from {
      translate: calc(var(--side) * (var(--travel) - var(--offset)));
      rotate: 0deg;
    }
    71% {
      translate: calc(var(--side) * (-0.04em - var(--offset)));
      rotate: calc(var(--side) * (var(--angle) + 1deg));
    }
  }
  @keyframes fade {
    from {
      opacity: 0.78;
    }
  }
  @keyframes land {
    from {
      translate: 0 -0.24em;
      animation-timing-function: ease-in;
    }
    53% {
      translate: 0 0.03em;
    }
    79% {
      translate: 0 -0.01em;
    }
  }
</style>
