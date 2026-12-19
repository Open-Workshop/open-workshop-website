<script lang="ts">
  import type { Hash } from './blurhash-client';
  import { drawToCanvas } from './blurhash.js';
  import { fallbackImage } from '#lib/config.ts';
  import { untrack } from 'svelte';
  let { src, hash }: { src: string; hash?: Hash } = $props();
  let canvas: HTMLCanvasElement | undefined = $state();
  let image: HTMLImageElement | undefined = $state();
  let loaded = $state(false);
  let actual = $state('');
  let painted = $state(false);
  $effect(() => {
    actual = src;
    loaded = untrack(() =>
      Boolean(image?.complete && image.naturalWidth && image.getAttribute('src') === src),
    );
    painted = false;
  });
  $effect(() => {
    if (!canvas || !hash || loaded) return;
    painted = drawToCanvas(
      canvas,
      hash.blurhash,
      32,
      Math.max(1, Math.min(96, Math.round((32 * hash.height) / hash.width))),
    );
  });
</script>

<div
  class="media"
  style:aspect-ratio={!loaded && hash ? hash.width + ' / ' + hash.height : undefined}
>
  {#if hash && !loaded}<canvas bind:this={canvas} hidden={!painted} aria-hidden="true"
    ></canvas>{/if}
  <img
    bind:this={image}
    src={actual || src}
    alt=""
    loading="lazy"
    class:visible={loaded || !painted}
    onload={() => (loaded = true)}
    onerror={() => {
      if (actual !== fallbackImage) actual = fallbackImage;
    }}
  />
</div>

<style>
  .media {
    position: relative;
    min-height: 70px;
    overflow: hidden;
    background: var(--background);
    max-height: 300px;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 300px;
    object-fit: contain;
    opacity: 0;
  }
  img.visible {
    opacity: 1;
  }
  canvas {
    position: absolute;
    width: 100%;
    height: 100%;
    inset: 0;
    object-fit: cover;
  }
  .media:has(canvas) img {
    position: absolute;
    inset: 0;
    height: 100%;
  }
  @media (max-width: 760px) {
    .media,
    img {
      max-height: 240px;
    }
  }
</style>
