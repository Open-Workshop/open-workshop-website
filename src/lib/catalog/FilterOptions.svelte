<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { PublicConfig } from '#lib/config.ts';
  import type { M } from '#lib/api/types.ts';
  import { fallbackImage } from '#lib/config.ts';
  import Icon from '#lib/ui/Icon.svelte';
  type Entry = { id: number; name: string; group?: M['TagRead']['group']; logo?: string };
  type Action = {
    label: string;
    icon: string;
    active: (id: number) => boolean;
    run: (entry: Entry) => void;
    disabled?: boolean;
    danger?: boolean;
  };
  let {
    config,
    kind,
    gameId,
    initial = [],
    actions,
  }: {
    config: PublicConfig;
    kind: 'tag' | 'mod';
    gameId?: number;
    initial?: Entry[];
    actions: Action[];
  } = $props();
  let query = $state('');
  let entries = $state<Entry[]>([]);
  let loading = $state(false);
  let failed = $state('');
  let hasNext = $state(false);
  let resultPage = $state(0);
  let open = $state(false);
  let root: HTMLDivElement;
  let input: HTMLInputElement;
  const uid = $props.id();
  const popupId = uid + '-results';
  let generation = 0;
  let timer: ReturnType<typeof setTimeout>;
  let request: AbortController | undefined;
  let rows = $derived(query.trim() ? entries : initial);
  let groups = $derived(
    Array.from(new Map(rows.map((row) => [row.group?.id ?? 0, row.group?.name ?? 'Основные']))),
  );
  function cancel() {
    clearTimeout(timer);
    request?.abort();
    generation++;
  }
  onDestroy(cancel);
  let scope = untrack(() => kind + ':' + (gameId ?? ''));
  $effect(() => {
    const next = kind + ':' + (gameId ?? '');
    if (scope === next) return;
    scope = next;
    cancel();
    query = '';
    entries = [];
    loading = false;
    failed = '';
    hasNext = false;
    open = false;
  });
  function search() {
    cancel();
    entries = [];
    hasNext = false;
    failed = '';
    loading = Boolean(query.trim());
    open = kind === 'mod' && loading;
    if (!loading) return;
    timer = setTimeout(() => void load(0), 180);
  }
  function outside(event: PointerEvent) {
    if (open && !root?.contains(event.target as Node)) open = false;
  }
  function focusout(event: FocusEvent) {
    if (open && event.relatedTarget && !root?.contains(event.relatedTarget as Node)) open = false;
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open && root?.contains(event.target as Node)) {
      event.preventDefault();
      event.stopPropagation();
      input.focus();
      open = false;
    }
  }
  function placePopup(node: HTMLElement) {
    node.showPopover();
    const dialog = input.closest('dialog');
    const header = document.querySelector('.catalog-header');
    const siteHeader = document.querySelector('.site-header');
    const viewport = window.visualViewport;
    let frame = 0;
    function measure() {
      frame = 0;
      const rect = input.getBoundingClientRect();
      const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
      const gap = 6;
      const margin = 8;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
      const topBoundary =
        Math.max(
          viewportTop,
          dialog?.getBoundingClientRect().top ?? siteHeader?.getBoundingClientRect().bottom ?? 0,
          dialog ? 0 : (header?.getBoundingClientRect().bottom ?? 0),
        ) + margin;
      const bottomBoundary =
        Math.min(viewportBottom, dialog?.getBoundingClientRect().bottom ?? viewportBottom) - margin;
      const topSpace = rect.top - gap - topBoundary;
      const bottomSpace = bottomBoundary - rect.bottom - gap;
      if (rect.bottom <= topBoundary || rect.top >= bottomBoundary) {
        open = false;
        return;
      }
      const above = topSpace > bottomSpace;
      const width = Math.min(
        Math.max(rect.width, 340 * zoom),
        viewportRight - viewportLeft - 2 * margin,
      );
      node.style.width = `${width / zoom}px`;
      node.style.left = `${Math.max(viewportLeft + margin, Math.min(rect.left, viewportRight - width - margin)) / zoom}px`;
      node.style.top = above ? 'auto' : `${(rect.bottom + gap) / zoom}px`;
      node.style.bottom = above ? `${(window.innerHeight - rect.top + gap) / zoom}px` : 'auto';
      node.style.maxHeight = `${Math.min(380, Math.max(0, (above ? topSpace : bottomSpace) / zoom))}px`;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(input);
    if (header) observer.observe(header);
    if (dialog) observer.observe(dialog);
    // Measure after the sticky sidebar has applied its scroll offset.
    window.addEventListener('scroll', schedule, { passive: true });
    dialog?.addEventListener('scroll', schedule, { capture: true, passive: true });
    header?.addEventListener('transitionend', schedule);
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    return {
      destroy() {
        cancelAnimationFrame(frame);
        observer.disconnect();
        window.removeEventListener('scroll', schedule);
        dialog?.removeEventListener('scroll', schedule, true);
        header?.removeEventListener('transitionend', schedule);
        window.removeEventListener('resize', schedule);
        viewport?.removeEventListener('resize', schedule);
        viewport?.removeEventListener('scroll', schedule);
      },
    };
  }
  async function load(page: number) {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const current = ++generation;
    loading = true;
    failed = '';
    const params = new URLSearchParams({ kind, name: query.trim(), page: String(page) });
    if (gameId) params.set('game', String(gameId));
    try {
      const response = await fetch('/api/catalog/options?' + params, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(config.requestTimeoutMs)]),
      });
      if (!response.ok) throw new Error('Не удалось выполнить поиск');
      const data = (await response.json()) as { items: Entry[]; hasNext: boolean };
      if (current !== generation) return;
      entries = page
        ? [
            ...entries,
            ...data.items.filter((item) => !entries.some((entry) => entry.id === item.id)),
          ]
        : data.items;
      resultPage = page;
      hasNext = data.hasNext;
    } catch (cause) {
      if (current === generation)
        failed =
          cause instanceof Error && cause.name === 'TimeoutError'
            ? 'Поиск занял слишком много времени'
            : 'Не удалось выполнить поиск';
    } finally {
      if (current === generation) loading = false;
    }
  }
</script>

{#snippet row(entry: Entry)}
  <div class="option-row">
    {#if kind === 'mod'}<img
        class="option-logo"
        src={entry.logo || fallbackImage}
        alt=""
        onload={(event) => event.currentTarget.classList.add('loaded')}
        onerror={(event) => {
          if (event.currentTarget.getAttribute('src') !== fallbackImage)
            event.currentTarget.setAttribute('src', fallbackImage);
        }}
      />{/if}
    <span>{entry.name}</span>
    <div class="option-actions">
      {#each actions as action (action.label)}
        <button
          type="button"
          class:active={action.active(entry.id)}
          class:danger={action.danger}
          aria-label={action.label + ' ' + entry.name}
          title={action.label}
          aria-pressed={action.active(entry.id)}
          disabled={action.disabled}
          onclick={() => action.run(entry)}
        >
          <Icon name={action.icon} size={15} />
        </button>
      {/each}
    </div>
  </div>
{/snippet}
{#snippet status()}
  {#if loading}<small role="status">Поиск…</small>{:else if failed}<small
      class="error-text"
      role="alert"
    >
      {failed}
    </small><button onclick={() => load(entries.length ? resultPage + 1 : 0)}>
      Повторить
    </button>{:else if query.trim() && !rows.length}<small>
      Ничего не найдено
    </small>{:else if kind === 'tag' && query.trim() && hasNext}<button
      class="more"
      onclick={() => load(resultPage + 1)}
    >
      Показать ещё
    </button>{/if}
{/snippet}
<svelte:window onpointerdown={outside} onkeydown={keydown} />
<div class="options" role="group" bind:this={root} onfocusout={focusout} aria-busy={loading}>
  <input
    type="search"
    aria-label={kind === 'tag' ? 'Найти тег' : 'Найти мод'}
    placeholder={kind === 'tag' ? 'Найти тег' : 'Найти мод'}
    bind:value={query}
    bind:this={input}
    oninput={search}
    onfocus={() => {
      if (kind === 'mod' && query.trim()) open = true;
    }}
    aria-controls={kind === 'mod' && open ? popupId : undefined}
  />
  {#if kind === 'mod' && open && query.trim()}
    <div
      class="option-popup"
      id={popupId}
      popover="manual"
      use:placePopup
      role="region"
      aria-label="Результаты поиска модов"
    >
      {#if rows.length}<div class="action-legend">
          {#each actions as action (action.label)}<span class:disabled={action.disabled}>
              <Icon name={action.icon} size={13} />{action.icon === 'plus'
                ? 'Зависимость'
                : action.icon === 'minus'
                  ? 'Без зависимости'
                  : 'Без конфликта'}
            </span>{/each}
        </div>{/if}
      <div class="option-list">
        {#each rows as entry (entry.id)}{@render row(entry)}{/each}
      </div>
      {@render status()}
    </div>
  {:else if kind === 'tag'}
    {#each groups as [groupId, groupName] (`${gameId}:${groupId}`)}<details open={Boolean(query.trim())}>
        <summary>
          {groupName}
        </summary>{#each rows.filter((row) => (row.group?.id ?? 0) === groupId) as entry (entry.id)}{@render row(
            entry,
          )}{/each}
      </details>{/each}
    {@render status()}
  {/if}
</div>

<style>
  .options {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  input {
    width: 100%;
    min-width: 0;
  }
  .option-list {
    display: grid;
  }
  .option-popup {
    position: fixed;
    margin: 0;
    padding: 8px;
    background: var(--card);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 6px;
    box-shadow: 0 10px 24px #0008;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .action-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    color: var(--muted);
    font-size: 11px;
    padding: 3px 4px 8px;
    border-bottom: 1px solid var(--line);
  }
  .action-legend span {
    display: flex;
    gap: 3px;
    align-items: center;
  }
  .option-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 0;
    font-size: 13px;
  }
  .option-row > span {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }
  .option-popup .option-row {
    padding: 5px 3px;
    border-bottom: 1px solid var(--border);
  }
  .option-logo {
    flex: none;
    width: 42px;
    height: 32px;
    object-fit: contain;
    background: var(--background);
    background-image: url('/assets/images/image-not-found.webp');
    background-size: contain;
    background-position: center;
    background-repeat: no-repeat;
    border-radius: 3px;
  }
  .option-logo:global(.loaded) {
    background-image: none;
  }
  .option-actions {
    display: flex;
    gap: 3px;
    flex: none;
  }
  .option-actions button {
    padding: 3px;
    width: 25px;
    height: 25px;
    color: var(--muted);
  }
  .option-actions button.active {
    color: var(--success);
    background: #263b30;
    border-color: var(--success);
  }
  .option-actions button.danger.active {
    color: var(--danger);
    background: #3c292c;
    border-color: var(--danger);
  }
  .option-actions button:disabled {
    color: var(--muted);
    background: transparent;
    border-color: var(--border);
    opacity: 0.35;
    cursor: not-allowed;
  }
  .action-legend span.disabled {
    opacity: 0.45;
  }
  summary {
    cursor: pointer;
    color: var(--secondary);
    font-size: 13px;
    margin: 4px 0;
  }
  small {
    color: var(--muted);
  }
  .more {
    justify-self: start;
  }
</style>
