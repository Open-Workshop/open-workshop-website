<script lang="ts">
  import type { Hash } from './blurhash-client';
  import { drawToCanvas } from './blurhash.js';
  import { fallbackImage } from '#lib/config.ts';
  import { untrack } from 'svelte';
  let {
    src,
    hash,
    thumbnail = false,
  }: { src: string; hash?: Hash; thumbnail?: boolean } = $props();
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

<span
  class="media"
  class:thumbnail
  class:waiting={!loaded}
  style:aspect-ratio={!thumbnail && !loaded
    ? hash
      ? hash.width + ' / ' + hash.height
      : '518 / 281'
    : undefined}
>
  {#if !loaded}<span class="image-skeleton skeleton-shimmer" aria-hidden="true"></span>{/if}
  {#if hash && !loaded}<canvas bind:this={canvas} hidden={!painted} aria-hidden="true"
    ></canvas>{/if}
  <img
    bind:this={image}
    src={actual || src}
    alt=""
    loading="lazy"
    class:visible={loaded}
    onload={() => (loaded = true)}
    onerror={() => {
      if (actual !== fallbackImage) {
        actual = fallbackImage;
        loaded = false;
        painted = false;
      } else {
        loaded = true;
      }
    }}
  />
</span>

<style>
  .media {
    display: block;
    position: relative;
    overflow: hidden;
    max-height: 300px;
  }
  img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 300px;
    object-fit: contain;
    opacity: 0;
    transition: opacity 180ms ease;
  }
  .media.waiting {
    min-height: 70px;
    background: var(--background);
  }
  .media.thumbnail {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: var(--thumb-width, 100%);
    height: var(--thumb-height, 100%);
    min-height: 0;
    border-radius: 3px;
  }
  .thumbnail img {
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    border-radius: inherit;
  }
  img.visible {
    opacity: 1;
  }
  .image-skeleton {
    position: absolute;
    inset: 0;
  }
  canvas {
    position: absolute;
    width: 100%;
    height: 100%;
    inset: 0;
    object-fit: cover;
  }
  .media.waiting img {
    position: absolute;
    inset: 0;
    height: 100%;
  }
  @media (scripting: none) {
    img {
      opacity: 1;
    }
    .image-skeleton {
      display: none;
    }
    .media.waiting img {
      position: static;
      height: auto;
    }
  }
  @media (max-width: 912px) {
    .media,
    img {
      max-height: 240px;
    }
  }
</style>
