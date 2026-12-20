<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Resource } from '#lib/api/types.ts';
  import Icon from './Icon.svelte';
  import { createImageViewer } from './image-viewer';
  import { fallbackImage } from '#lib/config.ts';

  let {
    resources,
    compact = false,
    editable,
    busy,
    onCover,
    onRemove,
    onMove,
  }: {
    resources: Resource[];
    compact?: boolean;
    editable: boolean;
    busy: boolean;
    onCover: (id: number) => void;
    onRemove: (id: number) => void;
    onMove: (id: number, targetId: number) => void;
  } = $props();
  let ordered = $derived(
    [...resources].sort((a, b) => Number(b.type === 'logo') - Number(a.type === 'logo')),
  );
  let screenshots = $derived(ordered.filter((resource) => resource.type !== 'logo'));
  const viewer = createImageViewer();
  onDestroy(() => {
    viewer.destroy();
    if (scrollFrame) cancelAnimationFrame(scrollFrame);
  });
  let dragged = $state<number | null>(null);
  let target = $state<number | null>(null);
  let pointer: number | null = null;
  let scrollFrame = 0;
  let clientX = 0;
  let clientY = 0;
  let dragX = $state(0),
    dragY = $state(0);
  let ghostUrl = $derived(screenshots.find((item) => item.id === dragged)?.url);
  function updateGhost(event: PointerEvent) {
    clientX = event.clientX;
    clientY = event.clientY;
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    dragX = event.clientX / zoom;
    dragY = event.clientY / zoom;
  }

  function start(event: PointerEvent, resource: Resource) {
    if (!editable || busy || !event.isPrimary || event.button !== 0) return;
    pointer = event.pointerId;
    updateGhost(event);
    dragged = resource.id;
    target = null;
    (event.currentTarget as HTMLElement).setPointerCapture(pointer);
    scrollFrame = requestAnimationFrame(autoScroll);
  }
  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    updateGhost(event);
    updateTarget();
  }
  function updateTarget() {
    const tile = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>('[data-sortable-media]');
    const id = Number(tile?.dataset.sortableMedia);
    target =
      Number.isSafeInteger(id) && screenshots.some((item) => item.id === id) && id !== dragged
        ? id
        : null;
  }
  function autoScroll() {
    if (pointer === null) return;
    const edge = 90;
    const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const bottom = window.innerHeight;
    const distance =
      clientY < top + edge
        ? -Math.min(1, (top + edge - clientY) / edge)
        : clientY > bottom - edge
          ? Math.min(1, (clientY - bottom + edge) / edge)
          : 0;
    if (distance) {
      window.scrollBy(0, distance * 16);
      updateTarget();
    }
    scrollFrame = requestAnimationFrame(autoScroll);
  }
  function finish(event: PointerEvent, commit: boolean) {
    if (pointer !== event.pointerId) return;
    const from = dragged,
      to = target;
    pointer = null;
    cancelAnimationFrame(scrollFrame);
    dragged = null;
    target = null;
    if (commit && from !== null && to !== null) onMove(from, to);
  }
  function nudge(resource: Resource, direction: number) {
    const index = screenshots.findIndex((item) => item.id === resource.id);
    const destination = screenshots[index + direction];
    if (destination) onMove(resource.id, destination.id);
  }
  function showImage(index: number) {
    viewer.open(
      ordered.map((resource) => resource.url),
      index,
      'Изображение',
    );
  }
</script>

{#if ordered.length}
  <div class="media-gallery" class:compact aria-label="Изображения">
    {#each ordered as resource, index (resource.id)}
      {@const cover = resource.type === 'logo'}
      {@const position = screenshots.findIndex((item) => item.id === resource.id)}
      <article
        class="media-tile"
        class:cover
        class:dragging={dragged === resource.id}
        class:target={target === resource.id}
        data-sortable-media={cover ? undefined : resource.id}
      >
        <button
          class="media-image"
          type="button"
          onclick={() => showImage(index)}
          aria-label={cover ? 'Просмотреть обложку' : 'Просмотреть изображение ' + (position + 1)}
        >
          <img
            src={resource.url}
            alt=""
            onload={viewer.remember}
            onerror={(e) => {
              if (e.currentTarget.getAttribute('src') !== fallbackImage)
                e.currentTarget.setAttribute('src', fallbackImage);
            }}
          />
        </button>
        {#if cover}<div class="cover-badge"><Icon name="check" size={14} />Обложка</div>{/if}
        {#if editable}
          <div class="media-actions">
            {#if cover}<span class="cover-label">Первое изображение</span>
            {:else}<button
                type="button"
                class="cover-button"
                onclick={() => onCover(resource.id)}
                disabled={busy}
              >
                <Icon name="image" size={16} />На обложку
              </button>{/if}
            <button
              type="button"
              class="media-icon danger"
              title="Удалить"
              aria-label="Удалить изображение"
              disabled={busy}
              onclick={() => onRemove(resource.id)}
            >
              <Icon name="trash" size={17} />
            </button>
          </div>
          {#if !cover}<div class="media-order">
              <button
                type="button"
                class="media-icon drag-handle"
                aria-label={'Перетащить изображение ' + (position + 1)}
                title="Перетащите для изменения порядка"
                disabled={busy || screenshots.length < 2}
                onpointerdown={(e) => start(e, resource)}
                onpointermove={move}
                onpointerup={(e) => finish(e, true)}
                onpointercancel={(e) => finish(e, false)}
                onlostpointercapture={(e) => finish(e, false)}
              >
                <Icon name="grip" size={18} />
              </button>
              <span class="muted">{position + 1} / {screenshots.length}</span>
              <div class="move-buttons">
                <button
                  type="button"
                  class="media-icon previous"
                  aria-label="Переместить раньше"
                  title="Переместить раньше"
                  disabled={busy || position === 0}
                  onclick={() => nudge(resource, -1)}
                >
                  <Icon name="chevron" size={18} />
                </button>
                <button
                  type="button"
                  class="media-icon"
                  aria-label="Переместить позже"
                  title="Переместить позже"
                  disabled={busy || position === screenshots.length - 1}
                  onclick={() => nudge(resource, 1)}
                >
                  <Icon name="chevron" size={18} />
                </button>
              </div>
            </div>{/if}
        {/if}
      </article>
    {/each}
  </div>
  {#if dragged !== null && ghostUrl}<div
      class="drag-ghost"
      style:left={dragX + 'px'}
      style:top={dragY + 'px'}
      aria-hidden="true"
    >
      <img src={ghostUrl} alt="" />
    </div>{/if}
{:else}<div class="media-empty">
    <Icon name="image" size={30} />
    <p>Изображений пока нет</p>
  </div>{/if}

<style>
  .drag-ghost {
    position: fixed;
    z-index: 90;
    pointer-events: none;
    width: 110px;
    aspect-ratio: 16/10;
    transform: translate(-50%, -50%);
    background: var(--card);
    border: 2px solid var(--link);
    border-radius: 5px;
    box-shadow: 0 12px 30px #0009;
    overflow: hidden;
  }
  .drag-ghost img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .media-gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
    gap: 12px;
    max-width: 980px;
    align-items: start;
  }
  .media-gallery.compact {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .compact .media-tile:not(.cover) {
    display: grid;
    grid-template-columns: minmax(80px, 34%) minmax(0, 1fr);
    grid-template-areas: 'photo actions' 'photo order';
    align-items: center;
  }
  .compact .media-tile:not(.cover) .media-image {
    grid-area: photo;
    align-self: stretch;
    min-height: 66px;
    aspect-ratio: auto;
  }
  .compact .media-tile:not(.cover) .media-actions {
    grid-area: actions;
    padding: 5px 6px;
    min-height: 36px;
  }
  .compact .media-tile:not(.cover) .media-order {
    grid-area: order;
    padding: 4px 6px;
  }
  .compact .cover-button {
    font-size: 12px;
    padding: 5px 6px;
    flex: 1;
  }
  .compact .cover-button :global(svg) {
    display: none;
  }
  .compact .media-icon {
    width: 28px;
    height: 28px;
  }
  .compact .media-order {
    gap: 4px;
  }
  .compact .media-tile:not(.cover) .media-image img {
    position: absolute;
    inset: 0;
  }
  .media-image:hover img {
    filter: brightness(1.08);
  }
  .media-tile {
    position: relative;
    min-width: 0;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
    transition:
      border-color 150ms,
      opacity 150ms,
      box-shadow 150ms;
  }
  .media-tile:hover,
  .media-tile:focus-within {
    border-color: var(--muted);
  }
  .media-tile.cover {
    border-color: #668d77;
  }
  .media-tile.dragging {
    opacity: 0.55;
  }
  .media-tile.target {
    border-color: var(--link);
    box-shadow: 0 0 0 2px var(--link);
  }
  .media-image {
    padding: 0;
    border: 0;
    border-radius: 0;
    width: 100%;
    display: block;
    position: relative;
    background: var(--background);
    aspect-ratio: 16/10;
    cursor: zoom-in;
  }
  .media-image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .cover-badge {
    position: absolute;
    left: 8px;
    top: 8px;
    display: flex;
    align-items: center;
    gap: 4px;
    background: #182f25eb;
    color: #addeb9;
    padding: 5px 8px;
    border-radius: 4px;
    font-size: 12px;
    pointer-events: none;
  }
  .media-actions,
  .media-order {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 8px;
  }
  .media-actions {
    min-height: 44px;
  }
  .media-order {
    border-top: 1px solid var(--border);
    font-size: 12px;
    padding-block: 4px;
  }
  .media-icon {
    width: 32px;
    height: 32px;
    flex: none;
    padding: 0;
  }
  .media-icon.danger {
    color: var(--danger);
  }
  .media-icon.danger:hover:enabled {
    background: #6e303a;
    color: #fff;
  }
  .cover-button {
    font-size: 13px;
    gap: 5px;
    padding: 6px 8px;
    min-height: 32px;
    white-space: nowrap;
  }
  .cover-label {
    font-size: 12px;
    color: var(--success);
  }
  .move-buttons {
    display: flex;
    gap: 4px;
  }
  .previous :global(svg) {
    transform: rotate(180deg);
  }
  .drag-handle {
    cursor: grab;
    touch-action: none;
  }
  .drag-handle:active {
    cursor: grabbing;
  }
  .media-empty {
    min-height: 180px;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 8px;
    border: 1px dashed var(--line);
    border-radius: 5px;
    color: var(--muted);
    max-width: 980px;
  }
  @media (max-width: 959px) and (min-width: 601px) {
    .media-gallery.compact {
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    }
    .compact .media-tile:not(.cover) {
      display: block;
    }
    .compact .media-tile:not(.cover) .media-image {
      aspect-ratio: 16/10;
    }
  }
  @media (max-width: 460px) {
    .compact .media-tile:not(.cover) {
      display: block;
    }
    .compact .media-tile:not(.cover) .media-image {
      aspect-ratio: 16/9;
    }
    .media-gallery.media-gallery {
      grid-template-columns: 1fr;
    }
    .media-image {
      aspect-ratio: 16/9;
    }
  }
  @media (max-width: 600px) {
    .media-gallery {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 126px), 1fr));
      gap: 8px;
    }
    .media-actions {
      gap: 4px;
      flex-wrap: wrap;
      padding: 6px;
    }
    .cover-button {
      flex: 1;
      padding: 5px;
      font-size: 12px;
    }
    .cover-button :global(svg) {
      display: none;
    }
    .media-order {
      padding: 4px;
      gap: 3px;
    }
    .media-icon {
      width: 27px;
      height: 32px;
    }
    .cover-label {
      flex: 1;
      font-size: 11px;
    }
    .cover-badge {
      left: 5px;
      top: 5px;
      font-size: 11px;
    }
  }
</style>
