<script lang="ts">
  let {
    cover,
    split = false,
  }: {
    cover: 'harmony' | 'framework' | 'alien-races' | 'character-editor';
    split?: boolean;
  } = $props();
</script>

<div class="art" class:split style:--cover={'url(/assets/images/status/' + cover + '.webp)'}>
  {#if split}<div class="slice"></div>{/if}
</div>

<style>
  .art,
  .art::before,
  .slice {
    position: absolute;
    inset: 0;
  }
  .art::before,
  .slice {
    content: '';
    background: var(--cover) center/100% 100% no-repeat;
  }
  .split::before {
    clip-path: polygon(0 0, 100% 0, 100% 39%, 0 39%, 0 53%, 100% 53%, 100% 100%, 0 100%);
  }
  .slice {
    clip-path: inset(40.5% 0 48.5%);
    transform: translateX(calc(-5% * var(--side)));
  }
  @media (prefers-reduced-motion: no-preference) {
    .slice {
      animation: break-signal 0.61s var(--status-scene-delay) ease-in-out backwards;
    }
  }
  @keyframes break-signal {
    0%,
    39% {
      transform: none;
    }
    54% {
      transform: translateX(calc(-10% * var(--side)));
    }
    67% {
      transform: translateX(calc(-2.5% * var(--side)));
    }
  }
</style>
