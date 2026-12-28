<script lang="ts">
  import { Graph, layout } from '@dagrejs/dagre';
  import { untrack } from 'svelte';
  import { canvasGestures, fitView, transformView, type View, type Point } from '#lib/ui/canvas.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';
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
    const size = formatSize(item.sizeDirect);
    if (preview && !item.auto_added)
      return retained.has(item.id) ? t('Останется в сборке') : t('Убрать из сборки');
    if (item.id === active.id) return t('Выбран') + ' · ' + size;
    if (related.shared.has(item.id)) return t('Общая зависимость') + ' · ' + size;
    return size;
  }
  function route(points: { x: number; y: number }[]) {
    // Draw the arrowhead in the path coordinate system so browser zoom scales it with the line.
    const tip = points.at(-1)!;
    const tail = points.at(-2)!;
    const orthogonal = points.length === 3 && tip.y - points[0].y > 32;
    const angle =
      orthogonal && Math.abs(tip.x - points[0].x) >= 4
        ? Math.PI / 2
        : Math.atan2(tip.y - tail.y, tip.x - tail.x);
    const arrow = [-1, 1].map((side) => [
      tip.x - 7 * Math.cos(angle) + side * 4 * Math.sin(angle),
      tip.y - 7 * Math.sin(angle) - side * 4 * Math.cos(angle),
    ]);
    const head = ['M', ...arrow[0], 'L', tip.x, tip.y, 'L', ...arrow[1]].join(' ');
    return connector(points) + ' ' + head;
  }
  function connector(points: { x: number; y: number }[]) {
    // Keep the short links orthogonal, with rounded corners between adjacent ranks.
    if (points.length === 3) {
      const [a, , b] = points;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      if (Math.abs(dx) < 4) return 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y;
      if (dy > 32) {
        const r = Math.min(10, Math.abs(dx) / 2),
          dir = Math.sign(dx),
          mid = (a.y + b.y) / 2;
        return [
          'M',
          a.x,
          a.y,
          'V',
          mid - r,
          'Q',
          a.x,
          mid,
          a.x + dir * r,
          mid,
          'H',
          b.x - dir * r,
          'Q',
          b.x,
          mid,
          b.x,
          mid + r,
          'V',
          b.y,
        ].join(' ');
      }
    }
    const [first, ...rest] = points;
    let path = 'M' + first.x + ' ' + first.y;
    for (let i = 0; i < rest.length; i++) {
      const current = rest[i],
        next = rest[i + 1];
      if (!next) {
        path += ' L' + current.x + ' ' + current.y;
        break;
      }
      path +=
        ' Q' +
        current.x +
        ' ' +
        current.y +
        ' ' +
        (next.x + current.x) / 2 +
        ' ' +
        (next.y + current.y) / 2;
    }
    return path;
  }
  let diagram = $derived.by(() => {
    const g = new Graph();
    g.setGraph({ rankdir: 'TB', nodesep: 34, ranksep: 86, marginx: 24, marginy: 20 });
    const ids = new Set(visible.map((m) => m.id));
    const edges = draft.current.edges.filter(
      (e) => ids.has(e.source_mod_id) && ids.has(e.target_mod_id),
    );
    const linked = new Set(edges.flatMap((e) => [e.source_mod_id, e.target_mod_id]));
    const joined = visible.filter((m) => linked.has(m.id)),
      single = visible.filter((m) => !linked.has(m.id));
    for (const item of joined)
      g.setNode(String(item.id), {
        width: item.auto_added ? 240 : 288,
        height: item.auto_added ? 64 : 74,
      });
    for (const e of edges) g.setEdge(String(e.source_mod_id), String(e.target_mod_id), {});
    if (joined.length) layout(g);
    // Keep world positions stable on resize. Balance the loose cards below the graph
    // for a landscape viewport instead of growing a long strip below the fold.
    const top = g.graph().height ?? 0;
    const linkedWidth = g.graph().width ?? 0;
    let columns = 1;
    while (
      columns < single.length &&
      columns * 306 < 2 * (top + Math.ceil(single.length / columns) * 88)
    )
      columns++;
    const w = Math.max(linkedWidth, single.length ? columns * 306 + 20 : 0);
    const offset = (w - linkedWidth) / 2;
    const h = top + (single.length ? Math.ceil(single.length / columns) * 88 + 28 : 0);
    const nodes = joined
      .map((item) => {
        const node = g.node(String(item.id));
        return { item, ...node, x: node.x + offset };
      })
      .concat(
        single.map((item, i) => ({
          item,
          x: w / 2 + ((i % columns) - (columns - 1) / 2) * 306,
          y: top + 53 + Math.floor(i / columns) * 88,
          width: 286,
          height: 74,
        })),
      );
    const lines = g
      .edges()
      .map((e) => ({ path: route(g.edge(e).points), id: Number(e.v), target: Number(e.w) }));
    return { w, h, nodes, lines, offset };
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
  <header>
    <h2>{preview ? t('Что изменится при удалении') : t('Связи модов')}</h2>
    {#if preview}<span class="muted">{t('Предпросмотр')}</span>
    {:else}
      <div class="switch">
        <button class:active={!whole} aria-pressed={!whole} onclick={() => (whole = false)}>
          {t('Связанные моды')}
        </button>
        <button class:active={whole} aria-pressed={whole} onclick={() => (whole = true)}>
          {t('Вся сборка')}
        </button>
      </div>
    {/if}
    {#if typeof document !== 'undefined' && document.fullscreenEnabled}<button
        aria-label={expanded ? t('Свернуть') : t('На весь экран')}
        title={expanded ? t('Свернуть') : t('На весь экран')}
        onclick={fullscreen}
      >
        <Icon name={expanded ? 'close' : 'fullscreen'} size={16} />
      </button>{/if}
  </header>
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
        <g transform={'translate(' + diagram.offset + ',0)'}>
          {#each diagram.lines as line}
            {@const color = preview
              ? retained.has(line.target)
                ? 'kept'
                : 'removed'
              : related.shared.has(line.id)
                ? 'kept'
                : related.own.has(line.id)
                  ? 'own'
                  : 'other'}
            <path
              class={color}
              d={line.path}
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              fill="none"
            />
          {/each}
        </g>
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
          onclick={() => choose(node.item.id)}
        >
          <PackItem item={node.item} detail={detail(node.item)} />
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
      </span><span class="other">{t('Связанные моды')}</span>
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
  </div>
  <footer>
    {#if preview}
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
    {:else}
      {@const deps = draft.items.filter((m) => related.own.has(m.id) && m.id !== active.id)}
      <PackItem
        item={active}
        detail={t('Зависимости') +
          ': ' +
          deps.length +
          ' · ' +
          t('Уже в модпаке') +
          ': ' +
          deps.filter((m) => draft.originalIds.has(m.id)).length}
      />
      <button disabled={draft.pending || draft.failed} onclick={() => (draft.removal = active.id)}>
        <Icon name="minus" size={15} />{t('Убрать из сборки')}
      </button>
    {/if}
  </footer>
</div>

<style>
  .graph {
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    background: var(--background);
  }
  .graph:fullscreen {
    padding: 24px;
  }
  header,
  footer,
  .legend,
  .switch,
  .zoom {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header {
    margin-bottom: 12px;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 19px;
    margin: 0 auto 0 0;
  }
  header button,
  .zoom button {
    font-size: 13px;
    padding: 6px 9px;
  }
  .switch,
  .zoom {
    gap: 0;
  }
  .switch button {
    border-radius: 0 4px 4px 0;
  }
  .switch button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .switch .active {
    background: var(--control);
    font-weight: bold;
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
  .zoom,
  .legend b {
    margin-left: auto;
  }
  .zoom button.quiet {
    min-width: 46px;
    font-variant-numeric: tabular-nums;
    border-color: transparent;
  }
  .zoom button {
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
  footer > button:first-of-type {
    margin-left: auto;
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
