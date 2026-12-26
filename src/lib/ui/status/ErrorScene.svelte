<script lang="ts">
  import ErrorCode from './ErrorCode.svelte';
  import SceneCard from './SceneCard.svelte';
  let { status }: { status: number } = $props();
</script>

<div
  class="scene"
  class:missing={status === 404}
  class:locked={status === 403}
  class:broken={status >= 500}
  aria-hidden="true"
>
  {#each ['left', 'right'] as side}
    {@const left = side === 'left'}
    <div class="wing" class:right={!left}>
      <div class="card far">
        <SceneCard cover={left ? 'framework' : 'character-editor'} />
      </div>
      <div class="card near">
        <SceneCard cover={left ? 'harmony' : 'alien-races'} split={status >= 500} />
      </div>
      {#if status === 403}<div class="stop"></div>{/if}
    </div>
  {/each}
  <ErrorCode {status} />
</div>

<style>
  .scene {
    --glow: 31 53 78;
    --gap: 2.67em;
    --w: 2.3em;
    --travel: 0.47em;
    --lift: -0.09em;
    --angle: 6deg;
    --slide: 0.48em;
    display: grid;
    place-items: center;
    position: relative;
    font-size: clamp(64px, 7.36cqw, 100px);
    height: 2.28em;
    isolation: isolate;
  }
  .scene::before {
    content: '';
    position: absolute;
    z-index: -1;
    width: 8em;
    height: 4.64em;
    background: radial-gradient(
      ellipse closest-side,
      rgb(var(--glow) / 0.62),
      rgb(var(--glow) / 0.33) 43%,
      transparent
    );
  }
  .locked {
    --glow: 79 54 31;
  }
  .broken {
    --glow: 89 37 40;
  }
  .wing {
    --side: 1;
    --lag: var(--status-scene-delay);
    --tilt: 1deg;
    position: absolute;
    width: 5.15em;
    height: 100%;
    right: calc(50% + var(--gap));
  }
  .right {
    --side: -1;
    --lag: calc(var(--status-scene-delay) + 50ms);
    --tilt: 4deg;
    left: calc(50% + var(--gap));
    right: auto;
  }
  .wing::after {
    content: '';
    position: absolute;
    inset: -0.6em -0.2em;
    background: linear-gradient(
      to right,
      var(--background) 15%,
      #111214b8 45%,
      #11121430 84%,
      transparent
    );
  }
  .right::after {
    transform: scaleX(-1);
  }
  .card {
    position: absolute;
    width: var(--w);
    aspect-ratio: 5/4;
    top: 50%;
    margin-top: calc(var(--w) * -0.4);
    right: 0;
    opacity: 0.72;
    filter: drop-shadow(0 0.14em 0.26em #0005);
  }
  .right .card {
    left: 0;
    right: auto;
  }
  .far {
    margin-inline: calc(var(--w) + 0.16em);
    opacity: 0.45;
    filter: none;
    --angle: 9.6deg;
    --travel: 0.31em;
  }
  .missing .card {
    rotate: calc(var(--angle) * var(--side));
  }
  .missing .far {
    top: calc(50% + 0.3em);
  }
  .stop {
    position: absolute;
    top: 50%;
    right: -0.4em;
    margin-top: -1.33em;
    width: 2px;
    height: 2.66em;
    background: linear-gradient(transparent, #f4cc8c 42% 58%, transparent);
  }
  .right .stop {
    left: -0.4em;
    right: auto;
  }
  .broken .card {
    rotate: var(--tilt);
  }
  .broken .near {
    top: calc(50% - 0.1em * var(--side));
  }
  @container (max-width: 720px) {
    .scene {
      font-size: min(13.46cqw, 76px);
      height: 2.94em;
      --gap: 2.3em;
      --w: 2.94em;
      --angle: 5deg;
      --travel: 0.25em;
      --slide: 0.34em;
    }
    .card {
      opacity: 0.55;
    }
    .far {
      display: none;
    }
    .stop {
      right: -0.2em;
      height: 3em;
      margin-top: -1.5em;
    }
    .right .stop {
      left: -0.2em;
    }
    .wing {
      width: 2.8em;
    }
    .wing::after {
      background: linear-gradient(to right, var(--background) 28%, #11121499 62%, transparent);
    }
  }

  /* Translate each card in screen axes while it turns around its own centre. */
  @media (prefers-reduced-motion: no-preference) {
    .missing .card {
      animation:
        fan 0.82s var(--lag) ease-in-out backwards,
        tilt 0.86s var(--lag) ease-in-out backwards,
        lift 0.72s var(--lag) ease-in-out backwards;
    }
    .missing .far {
      animation-name: fan, tilt, drop;
      animation-delay: calc(var(--lag) + 80ms);
      animation-duration: 0.85s, 0.96s, 0.91s;
    }
    .locked .card {
      animation: slide 0.72s var(--status-scene-delay) ease-in-out backwards;
    }
    .locked .stop {
      animation: appear 0.82s var(--status-scene-delay) ease-in-out backwards;
    }
    .broken .card {
      animation: disrupt 0.71s var(--status-scene-delay) ease-in-out backwards;
    }
  }
  @keyframes fan {
    0% {
      translate: calc(var(--travel) * var(--side));
      animation-timing-function: cubic-bezier(0.26, 0, 0.22, 1);
    }
    67% {
      translate: calc(var(--travel) * var(--side) * -0.05);
    }
    100% {
      translate: none;
    }
  }
  @keyframes tilt {
    0% {
      rotate: 0deg;
      animation-timing-function: cubic-bezier(0.34, 0, 0.29, 1);
    }
    67% {
      rotate: calc((var(--angle) + 0.6deg) * var(--side));
    }
  }
  @keyframes lift {
    0%,
    100% {
      transform: none;
    }
    31% {
      transform: translateY(var(--lift));
      animation-timing-function: cubic-bezier(0.34, 0, 0.25, 1);
    }
  }
  @keyframes drop {
    0% {
      transform: translateY(-0.3em);
      animation-timing-function: cubic-bezier(0.42, 0, 0.27, 1);
    }
    73% {
      transform: translateY(0.013em);
    }
    100% {
      transform: none;
    }
  }
  @keyframes slide {
    0% {
      transform: translateX(calc(-1 * var(--slide) * var(--side)));
      animation-timing-function: ease-in;
    }
    67%,
    100% {
      transform: none;
    }
    78% {
      transform: translateX(calc(-0.06em * var(--side)));
    }
  }
  @keyframes appear {
    0% {
      scale: 1 0.1;
      opacity: 0;
    }
    54% {
      scale: 1 1;
      opacity: 1;
    }
    67% {
      scale: 1 1.08;
    }
  }
  @keyframes disrupt {
    0%,
    35% {
      translate: 0 calc(0.1em * var(--side));
    }
    48% {
      translate: calc(0.07em * var(--side)) calc(-0.04em * var(--side));
    }
    62% {
      translate: calc(-0.03em * var(--side)) calc(0.02em * var(--side));
    }
    100% {
      translate: none;
    }
  }
</style>
