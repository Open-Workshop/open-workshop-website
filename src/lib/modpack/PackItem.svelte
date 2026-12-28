<script lang="ts">
  import type { Entry } from './graph.ts';
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { fallbackImage } from '#lib/config.ts';
  let { item, detail }: { item: Entry; detail?: string } = $props();
</script>

<span class="mod-item" title={item.name}>
  <img
    src={item.logo || fallbackImage}
    alt=""
    onerror={(e) => {
      if (e.currentTarget.getAttribute('src') !== fallbackImage)
        e.currentTarget.setAttribute('src', fallbackImage);
    }}
  />
  <span>
    <strong><AdultBadge adult={item.adult} />{item.name}</strong>{#if detail}<small>
        {detail}
      </small>{/if}
  </span>
</span>

<style>
  .mod-item {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 9px;
    text-align: left;
    line-height: 1.22;
  }
  img {
    width: var(--thumb, 36px);
    height: var(--thumb, 36px);
    object-fit: cover;
    flex: none;
    border-radius: 3px;
  }
  .mod-item span {
    min-width: 0;
  }
  strong {
    font-size: var(--name-size, 14px);
    overflow-wrap: anywhere;
    display: -webkit-box;
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  small {
    font-size: 12px;
    display: block;
    color: var(--muted);
    margin-top: 3px;
    font-weight: 400;
  }
</style>
