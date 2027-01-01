<script lang="ts">
  import { diagramFor } from './layout.ts';
  import { untrack } from 'svelte';
  import { canvasGestures, fitView, transformView, type View, type Point } from '#lib/ui/canvas.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';
  import PackItem from './PackItem.svelte';
  import type { PackDraft } from './draft.svelte.ts';
  import { branch, bytes, type Entry } from './graph.ts';

  let { draft, active, choose }: { draft: PackDraft; active: Entry; choose: (id: number) => void } =
    $props();
  const { t, formatSize, plural } = useLanguage();
  let whole = $state(false);
  let frame: HTMLElement;
  let expanded = $state(false);
  let width = $state(0);
  let height = $state(0);
  let preview = $derived(draft.removal !== null);
  let related = $derived(branch(draft.items, draft.current.edges, active.id));
  let retained = $derived(new Set(draft.remaining.map((m) => m.id)));
  let count = $derived(draft.items.length - draft.remaining.length);
  let visible = $derived(whole && !preview ? draft.items : related.items);
  function tone(id: number) {
    if (preview) return retained.has(id) ? 'kept' : 'removed';
    return active.id === id
      ? 'selected'
      : related.shared.has(id)
        ? 'kept'
        : related.own.has(id)
          ? 'own'
          : 'other';
  }
  function detail(item: Entry) {
    if (preview && !item.auto_added)
      return retained.has(item.id) ? t('Останется в сборке') : t('Убрать из сборки');
    return item.version_name ? undefined : formatSize(item.sizeDirect);
  }
  const diagram = $derived(diagramFor(visible, draft.current.edges));
  let hover = $state<number>();
  const focus = $derived(hover ?? active.id);
  const links = $derived.by(() => {
    const direct = [],
      branch = [],
      background = [];
    for (const edge of diagram.lines) {
      if (edge.id === focus || edge.target === focus) direct.push(edge);
      else if (related.own.has(edge.id)) branch.push(edge);
      else background.push(edge);
    }
    return { direct, branch, background };
  });
  let fit = $derived(fitView(width, height, diagram.w, diagram.h));
  // A different branch gets a fresh camera. Clicking another mod within
  // the same graph keeps the current pan and zoom.
  let scope = $derived(
    (preview ? 'preview' : whole ? 'all' : 'branch') + ':' + visible.map((m) => m.id).join(','),
  );
  let manual = $state.raw<View | null>(null);
  let overview = $state(false);
  $effect.pre(() => {
    void scope;
    manual = null;
    overview = false;
  });
  let selected = $derived(diagram.nodes.find((n) => n.item.id === active.id));
  // Opening a large pack at overview scale makes the labels unreadable.
  let view = $derived(
    manual ?? (!overview && fit.scale < 0.6 && selected ? centered(selected) : fit),
  );
  function centered(node: Point, scale = 1) {
    return { x: -node.x * scale, y: -node.y * scale, scale };
  }
  // Keep the grid legible across zoom levels.
  let grid = $derived((20 * view.scale) / 2 ** Math.floor(Math.log2(view.scale)));
  let minScale = $derived(Math.min(0.1, fit.scale));
  const maxScale = 4;
  const center = { x: 0, y: 0 };
  function move(factor: number, from: Point = center, to = from) {
    const scale = Math.max(minScale, Math.min(maxScale, view.scale * factor));
    manual = transformView(view, scale, from, to);
  }
  function fitAll() {
    manual = null;
    overview = true;
  }
  function reset() {
    manual = transformView(view, 1, center);
  }
  export function focusSelected() {
    if (selected) manual = centered(selected, Math.max(1, view.scale));
  }
  function reveal(node: { x: number; y: number; width: number; height: number }) {
    const { x, y, scale } = view;
    const dx = node.x * scale,
      dy = node.y * scale;
    if (
      Math.abs(dx + x) * 2 + node.width * scale > width ||
      Math.abs(dy + y) * 2 + node.height * scale > height
    ) {
      manual = centered(node, scale);
    }
  }
  $effect.pre(() => {
    const node = selected;
    untrack(() => {
      if (manual && node) reveal(node);
    });
  });
  const gestures = { move, fit: fitAll, reset, focus: focusSelected };
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frame.requestFullscreen();
  }
</script>

<svelte:document onfullscreenchange={() => (expanded = document.fullscreenElement === frame)} />
<div class="graph" bind:this={frame}>
  <span hidden id="canvas-help">{t('Тяните для перемещения, крутите колесо для масштаба.')}</span>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the canvas action handles keyboard pan, zoom and fit) -->
  <div
    class="canvas"
    role="application"
    aria-label={t('Связи модов')}
    aria-describedby="canvas-help"
    aria-keyshortcuts="Shift+1 Shift+2 0 ArrowUp ArrowDown ArrowLeft ArrowRight"
    tabindex="0"
    use:canvasGestures={gestures}
    bind:clientWidth={width}
    bind:clientHeight={height}
    style:background-position={'calc(50% + ' + view.x + 'px) calc(50% + ' + view.y + 'px)'}
    style:background-size={grid + 'px ' + grid + 'px'}
  >
    <div
      class="plane"
      style:width={diagram.w + 'px'}
      style:height={diagram.h + 'px'}
      style:transform={'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')'}
    >
      <svg width={diagram.w} height={diagram.h} aria-hidden="true">
        {#each [links.background, links.branch, links.direct] as group, i}
          <g class:muted={i === 0 && !preview && visible.length > 10}>
            {#each group as line}
              <path
                class={preview
                  ? retained.has(line.target)
                    ? 'kept'
                    : 'removed'
                  : i === 2 || i === 1
                    ? 'own'
                    : 'other'}
                d={line.path}
                stroke="currentColor"
                stroke-width={i === 2 ? 2 : 1.45}
                stroke-linecap="round"
                stroke-linejoin="round"
                fill="none"
              />
            {/each}
          </g>
        {/each}
      </svg>
      {#each diagram.nodes as node (node.item.id)}
        <button
          class={'node ' + tone(node.item.id)}
          style:left={node.x - node.width / 2 + 'px'}
          style:top={node.y - node.height / 2 + 'px'}
          style:width={node.width + 'px'}
          style:height={node.height + 'px'}
          onfocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) reveal(node);
          }}
          disabled={preview}
          onpointerenter={() => (hover = node.item.id)}
          onpointerleave={() => (hover = undefined)}
          onclick={() => choose(node.item.id)}
        >
          <PackItem build={!preview} item={node.item} detail={detail(node.item)} />
        </button>
      {/each}
    </div>
  </div>
  <div class="legend">
    {#if preview}
      <span class="removed">{t('Уйдут из сборки')} · {count}</span><span class="kept">
        {t('Останутся')} · {visible.length - count}
      </span>
      <b>
        {draft.remaining.length}
        {plural(draft.remaining.length, t('мод'), t('мода'), t('модов'))} · {formatSize(
          bytes(draft.remaining),
        )}
      </b>
    {:else}
      <span class="own">{t('Выбранная ветка')}</span><span class="kept">
        {t('Общие зависимости')}
      </span>
    {/if}
    <div class="tools">
      {#if !preview}
        <SegmentedControl
          label={t('Связи модов')}
          value={whole}
          options={[
            { value: false, label: t('Связанные моды') },
            { value: true, label: t('Вся сборка') },
          ]}
          onchange={(next) => (whole = next)}
        />
      {/if}
      <div class="zoom">
        <button
          title={t('Уменьшить') + ' (−)'}
          disabled={view.scale <= minScale}
          aria-label={t('Уменьшить')}
          onclick={() => move(1 / 1.25)}
        >
          <Icon name="minus" size={14} />
        </button>
        <button class="quiet" title={t('Масштаб 100%') + ' (0)'} onclick={reset}>
          {Math.round(view.scale * 100) || '<1'} %
        </button>
        <button
          title={t('Увеличить') + ' (+)'}
          disabled={view.scale >= maxScale}
          aria-label={t('Увеличить')}
          onclick={() => move(1.25)}
        >
          <Icon name="plus" size={14} />
        </button>
        <button
          class="fit"
          title={t('Вписать схему') + ' (Shift + 1)'}
          aria-label={t('Вписать схему')}
          onclick={fitAll}
        >
          <Icon name="fit" size={16} />
        </button>
      </div>
      {#if typeof document !== 'undefined' && document.fullscreenEnabled}<button
          aria-label={expanded ? t('Свернуть') : t('На весь экран')}
          title={expanded ? t('Свернуть') : t('На весь экран')}
          onclick={fullscreen}
        >
          <Icon name={expanded ? 'close' : 'fullscreen'} size={16} />
        </button>{/if}
    </div>
  </div>
  {#if preview}
    <footer>
      <div>
        <strong>
          {t('Освободится {0}', formatSize(bytes(draft.items) - bytes(draft.remaining)))}
        </strong>
        {#if !draft.remaining.length}<small>{t('В модпаке не останется модов.')}</small>
        {:else if draft.parents.has(active.id)}<small>
            {t('Этот мод нужен другим модам в сборке.')}
          </small>
        {:else if related.shared.size}<small>
            {t('Общие зависимости других модов останутся в сборке.')}
          </small>{/if}
      </div>
      <button onclick={() => (draft.removal = null)} disabled={draft.pending}>{t('Отмена')}</button>
      <button class="remove" disabled={draft.pending} onclick={() => draft.remove()}>
        <Icon name="minus" size={16} />{t('Убрать')}
        {count}
        {plural(count, t('мод'), t('мода'), t('модов'))}
      </button>
    </footer>
  {/if}
</div>

<style>
  .graph {
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto auto;
    background: var(--background);
  }
  .graph:fullscreen .canvas,
  .graph:fullscreen .legend {
    border: 0;
    border-radius: 0;
  }
  .graph:fullscreen .legend {
    border-top: 1px solid var(--border);
  }
  .graph:fullscreen footer {
    padding: 12px 14px;
  }
  .tools,
  footer,
  .legend,
  .zoom {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tools {
    margin-left: auto;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .zoom {
    gap: 0;
  }
  .canvas,
  .legend {
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .canvas {
    position: relative;
    overflow: clip;
    border-radius: 5px 5px 0 0;
    background-image: radial-gradient(circle, #ffffff19 0.8px, transparent 1px);
    touch-action: none;
    user-select: none;
    cursor: grab;
  }
  .canvas:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }
  .plane {
    position: absolute;
    top: 50%;
    left: 50%;
    transform-origin: top left;
  }
  .canvas:global(.hand) .node {
    cursor: grab;
  }
  .canvas:global(.panning),
  .canvas:global(.panning) .node {
    cursor: grabbing;
  }
  .node :global(img) {
    pointer-events: none;
  }
  g.muted {
    opacity: 0.33;
  }
  .plane svg {
    display: block;
    pointer-events: none;
    overflow: visible;
  }
  .node {
    position: absolute;
    justify-content: flex-start;
    background: var(--card);
    border-color: color-mix(in srgb, currentColor 60%, transparent);
    padding: 7px 10px;
  }
  .node:disabled {
    pointer-events: none;
    opacity: 1;
  }
  .node :global(strong) {
    color: var(--text);
    line-height: 1.13;
  }
  .node:not(.other) :global(small) {
    color: inherit;
  }
  .node:hover:enabled {
    border-color: var(--text);
  }
  .kept {
    color: #8ed2a7;
  }
  .own,
  .selected {
    color: #99c7ff;
  }
  .other {
    color: #8596ad;
  }
  .removed {
    color: #ef9c97;
  }
  .node.kept {
    background: #1b2b26;
  }
  .node.removed {
    background: #332425;
  }
  .node.own {
    background: #1c2938;
  }
  .node.selected {
    background: #253446;
    border-color: var(--link);
  }
  .legend {
    padding: 9px 14px;
    gap: 16px;
    border-top: 0;
    border-radius: 0 0 5px 5px;
    flex-wrap: wrap;
    font-size: 12px;
    min-height: 48px;
  }
  .legend span {
    display: flex;
    gap: 7px;
    align-items: center;
  }
  .legend span::before {
    content: '';
    height: 7px;
    width: 7px;
    background: currentColor;
    border-radius: 50%;
  }
  .legend b {
    margin-left: auto;
  }
  .zoom button.quiet {
    min-width: 46px;
    font-variant-numeric: tabular-nums;
    border-color: transparent;
  }
  .zoom button,
  .tools > button {
    font-size: 13px;
    min-width: 28px;
    height: 28px;
    padding: 5px;
  }
  .zoom .fit {
    margin-left: 8px;
  }
  footer {
    padding-top: 18px;
  }
  footer > :first-child {
    margin-right: auto;
    min-width: 0;
  }
  footer button {
    flex: none;
    font-size: 14px;
  }
  footer small {
    display: block;
    color: var(--muted);
  }
  .remove {
    background: var(--danger);
    color: var(--accent-text);
    font-weight: bold;
  }
  .remove:hover:enabled {
    background: #fcc4c4;
  }
  @media (max-width: 1300px) {
    .legend {
      gap: 8px;
    }
    footer {
      flex-wrap: wrap;
      padding-top: 9px;
    }
  }
</style>
