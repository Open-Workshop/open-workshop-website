<script lang="ts">
  import type { CatalogCard, CatalogKind, M } from '#lib/api/types.ts';
  import type { CatalogQuery } from './query';
  import { formatNumber, formatSize } from '#lib/format.ts';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import CardMetrics from './CardMetrics.svelte';
  import RangeFilter from './RangeFilter.svelte';
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import CardImage from './CardImage.svelte';
  import { fetchBlurhashes, type Hash } from './blurhash-client';
  import type { PublicConfig } from '#lib/config.ts';
  import type { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  type Data = Awaited<ReturnType<typeof fetchCatalog>> &
    Awaited<ReturnType<typeof fetchCatalogFilters>>;
  let { data }: { data: Data & { config: PublicConfig } } = $props();
  let mode = $state<'grid' | 'table'>('grid');
  let selected = $state<CatalogCard | null>(null);
  let filterOpen = $state(false);
  let filterText = $state('');
  let extra = $state<CatalogCard[]>([]);
  let extraPagination = $state<Data['pagination'] | null>(null);
  let loadingMore = $state(false);
  let loadError = $state('');
  let generation = 0;
  $effect(() => {
    data.items;
    generation++;
    extra = [];
    extraPagination = null;
    loadingMore = false;
    loadError = '';
  });
  let pagination = $derived(extraPagination ?? data.pagination);
  let list = $derived([...data.items, ...extra]);
  let hashes = $state<Record<string, Hash>>({});
  let requested = new Set<string>();
  $effect(() => {
    const paths = list.map((card) => card.logo).filter((path) => !requested.has(path));
    if (!paths.length) return;
    for (const path of paths) requested.add(path);
    void fetchBlurhashes(data.config, paths).then((items) => {
      for (const item of items) hashes[item.path] = item;
    });
  });
  let sortOptions = $derived(
    data.query.kind === 'game'
      ? [
          ['mods_downloads', 'Популярные'],
          ['mods_count', 'Число модов'],
          ['name', 'По названию'],
          ['created_at', 'Новые'],
        ]
      : [
          ['downloads', 'Популярные'],
          ['rating', 'По рейтингу'],
          ['name', 'По названию'],
          ['created_at', 'Новые'],
          ['updated_at', 'Обновлённые'],
          ...(data.query.kind === 'mod'
            ? [
                ['file_updated_at', 'Обновление файлов'],
                ['size_direct', 'По размеру скачивания'],
                ['size_torrent', 'По размеру торрента'],
                ['size_unpacked', 'По весу мода'],
                ['dependents_count', 'По числу плагинов'],
              ]
            : []),
        ],
  );
  function navigate(values: Record<string, string | number | null | undefined>, reset = true) {
    const url = new URL(page.url.href);
    if (reset) url.searchParams.delete('page');
    for (const [key, value] of Object.entries(values)) {
      if (value === null || value === undefined || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, String(value));
    }
    selected = null;
    void goto(url, { reset: !reset });
  }
  function kindLink(kind: CatalogKind) {
    const params = new URLSearchParams({ kind });
    if (kind !== 'game' && data.query.game) params.set('game', String(data.query.game));
    if (data.query.author && kind !== 'game') params.set('author_id', String(data.query.author));
    return '/?' + params;
  }
  function cardLink(card: CatalogCard) {
    return card.kind === 'game' ? '/?kind=mod&game=' + card.id : '/' + card.kind + '/' + card.id;
  }
  function pageLink(index: number) {
    const url = new URL(page.url.href);
    url.searchParams.set('page', String(index));
    return url.pathname + url.search;
  }
  async function loadMore() {
    if (loadingMore || !pagination.has_next) return;
    loadingMore = true;
    loadError = '';
    const current = generation;
    const url = new URL('/api/catalog', page.url.href);
    url.search = page.url.search;
    url.searchParams.set('kind', data.query.kind);
    if (data.query.author) url.searchParams.set('author_id', String(data.query.author));
    url.searchParams.set('page', String(pagination.page + 1));
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Не удалось загрузить каталог');
      const result = (await response.json()) as {
        items: CatalogCard[];
        pagination: Data['pagination'];
      };
      if (current !== generation) return;
      const ids = new Set(list.map((card) => card.id));
      extra = [...extra, ...result.items.filter((card) => !ids.has(card.id))];
      extraPagination = result.pagination;
    } catch (cause) {
      if (current === generation)
        loadError = cause instanceof Error ? cause.message : 'Ошибка загрузки';
    } finally {
      if (current === generation) loadingMore = false;
    }
  }
  function autoLoad(node: HTMLElement, currentPage: number) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadError) void loadMore();
      },
      { rootMargin: '350px' },
    );
    observer.observe(node);
    return {
      update() {
        observer.unobserve(node);
        observer.observe(node);
      },
      destroy: () => observer.disconnect(),
    };
  }
  function toggleList(key: string, id: number, values: number[]) {
    navigate({
      [key]: (values.includes(id) ? values.filter((v) => v !== id) : [...values, id]).join(','),
    });
  }
  function setMode(value: 'grid' | 'table') {
    mode = value;
    selected = null;
    localStorage.setItem('ow-catalog-mode', value);
  }
  onMount(() => {
    mode = localStorage.getItem('ow-catalog-mode') === 'table' ? 'table' : 'grid';
  });
  // Keep the original reading order while placing each card into the shortest
  // available track after the natural image dimensions have been measured.
  function masonry(node: HTMLElement) {
    const measure = () => {
      node.style.gridRowEnd = 'span ' + Math.ceil((node.getBoundingClientRect().height + 9) / 5);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  function show(card: CatalogCard) {
    selected = selected?.id === card.id ? null : card;
    sheetFull = false;
  }
  let sheetFull = $state(false);
  let startY = 0;
  function sheetStart(event: PointerEvent) {
    startY = event.clientY;
  }
  function sheetEnd(event: PointerEvent) {
    const distance = event.clientY - startY;
    if (distance < -70) sheetFull = true;
    if (distance > 80) {
      if (sheetFull) sheetFull = false;
      else selected = null;
    }
  }
</script>

{#snippet filters()}
  <div class="filter-head">
    <strong>Фильтры</strong><a href={kindLink(data.query.kind)}>Сбросить</a>
  </div>
  {#if data.query.kind === 'game'}
    <label class="form-field">
      <span>Тип</span><select
        value={data.query.gameType}
        onchange={(e) => navigate({ game_type: e.currentTarget.value })}
      >
        <option value="all">Все</option><option value="game">Игры</option><option value="app">
          Приложения
        </option>
      </select>
    </label>
    <h3>Жанры</h3>
    {#each data.genres as genre (genre.id)}<label class="check">
        <input
          type="checkbox"
          checked={data.query.genres.includes(genre.id)}
          onchange={() => toggleList('genres', genre.id, data.query.genres)}
        />{genre.name}
      </label>{/each}
  {:else}
    <label class="form-field">
      <span>Контент 18+</span><select
        value={data.query.adult}
        onchange={(e) => navigate({ adult: e.currentTarget.value })}
      >
        <option value={0}>Без 18+</option><option value={-1}>Весь контент</option><option value={1}>
          Только 18+
        </option>
      </select>
    </label>
    {#if data.query.author}<label class="check">
        <input
          type="checkbox"
          checked={data.query.showNotPublic}
          onchange={(e) => navigate({ show_not_public: String(e.currentTarget.checked) })}
        />Включить закрытые
      </label>{/if}
    {#if data.query.kind === 'mod'}
      {#each [{ key: 'size_direct', label: 'Вес архива', min: data.query.directMin, max: data.query.directMax, range: data.feed?.size_direct }, { key: 'size_torrent', label: 'Торрент-дистрибуция', min: data.query.torrentMin, max: data.query.torrentMax, range: data.feed?.size_torrent }, { key: 'size_unpacked', label: 'Вес мода', min: data.query.unpackedMin, max: data.query.unpackedMax, range: data.feed?.size_unpacked }] as range}
        {#if range.range}<RangeFilter
            label={range.label}
            minimum={range.range.min ?? 0}
            maximum={range.range.max ?? 0}
            lower={range.min}
            upper={range.max}
            onchange={(min, max) =>
              navigate({ [range.key + '_min']: min, [range.key + '_max']: max })}
          />{/if}
      {/each}
      <div class="filter-head border-top"><strong>Зависимости и конфликты</strong></div>
      <label class="check">
        <input
          type="checkbox"
          checked={data.query.independent}
          onchange={(e) => navigate({ independents: e.currentTarget.checked ? 'yes' : null })}
        />Независимые моды
      </label>
      {#each [{ key: 'dependencies', label: 'Зависимости', ids: data.query.dependencies }, { key: 'excluded_dependencies', label: 'Исключить зависимость', ids: data.query.excludedDependencies }, { key: 'excluded_conflicts', label: 'Исключить конфликт', ids: data.query.excludedConflicts }] as filter}
        <details>
          <summary>+ {filter.label}</summary>
          <div class="chips">
            {#each filter.ids as id}<button
                class="tag"
                onclick={() => toggleList(filter.key, id, filter.ids)}
              >
                #{id} ×
              </button>{/each}
          </div>
          <EntityPicker
            config={data.config}
            kind="mod"
            gameId={data.query.game}
            placeholder="Найти мод"
            onselect={(v) => toggleList(filter.key, v.id, filter.ids)}
            disabled={data.query.independent && filter.key !== 'excluded_conflicts'}
          />
        </details>
      {/each}
    {/if}
    <div class="filter-head"><strong>Теги</strong></div>
    {#if data.game}
      <EntityPicker
        config={data.config}
        kind="tag"
        gameId={data.query.game}
        placeholder="Добавить тег"
        onselect={(v) => toggleList('tags', v.id, data.query.tags)}
      />
      <input
        class="tag-search"
        type="search"
        placeholder="Фильтр списка"
        aria-label="Фильтр списка тегов"
        bind:value={filterText}
      />
      {#each Array.from(new Map(data.tags.map( (tag) => [tag.group?.id ?? 0, tag.group?.name ?? 'Основные'] ))) as [groupId, groupName]}
        <details open>
          <summary>
            {groupName}
          </summary>{#each data.tags.filter((tag) => (tag.group?.id ?? 0) === groupId && tag.name
                .toLowerCase()
                .includes(filterText.toLowerCase())) as tag (tag.id)}
            <div class="tag-row">
              <label class="check">
                <input
                  type="checkbox"
                  checked={data.query.tags.includes(tag.id)}
                  onchange={() => toggleList('tags', tag.id, data.query.tags)}
                />{tag.name}
              </label><button
                aria-label={'Исключить ' + tag.name}
                title="Исключить тег"
                class:excluded={data.query.excludedTags.includes(tag.id)}
                onclick={() => toggleList('excluded_tags', tag.id, data.query.excludedTags)}
              >
                −
              </button>
            </div>
          {/each}
        </details>
      {/each}
    {:else}<p class="muted">Выберите игру, чтобы увидеть её теги.</p>{/if}
  {/if}
{/snippet}
{#snippet preview(card: CatalogCard)}
  <div class="preview-content">
    <div>
      <h2>{card.name}</h2>
      <div class="preview-meta">
        <span>
          <Icon name="download" />{formatNumber(card.downloads)}
        </span>{#if card.kind === 'mod'}<span>
            <Icon name="archive" />{formatSize(card.sizeDirect)}
          </span><span><Icon name="package" />{formatSize(card.sizeUnpacked)}</span><span>
            <Icon name="torrent" />{formatSize(card.sizeTorrent)}
          </span>{/if}
      </div>
    </div>
    <div class="description">{@html card.shortHtml || '<p>Описание отсутствует.</p>'}</div>
    <a class="primary" href={cardLink(card)}>
      {card.kind === 'game' ? 'К каталогу игры' : 'Подробнее'}<Icon name="chevron" />
    </a>
  </div>
{/snippet}
<section class="catalog-header">
  <a class="selected-game" href="/?kind=game">
    {#if data.game}<img src={data.game.logo} alt="" /><span>
        {data.game.name}<small>К выбору игры</small>
      </span>{:else}<span class="game-placeholder"><Icon name="grid" /></span><span>
        Все игры<small>Выбрать игру</small>
      </span>{/if}
  </a>
  <nav class="tabs" aria-label="Каталог">
    <a href={kindLink('mod')} class:active={data.query.kind === 'mod'}>Моды</a>
    <a href={kindLink('modpack')} class:active={data.query.kind === 'modpack'}>Модпаки</a>
    <a href={kindLink('game')} class:active={data.query.kind === 'game'}>Игры</a>
  </nav>
  <div class="catalog-controls">
    <button class="filter-button" onclick={() => (filterOpen = true)}>
      <Icon name="filter" />Фильтры
    </button>
    <div class="sort">
      <select
        aria-label="Сортировка"
        value={data.query.sort.replace(/^-/, '')}
        onchange={(e) =>
          navigate({ sort: (data.query.sort.startsWith('-') ? '-' : '') + e.currentTarget.value })}
      >
        {#each sortOptions as [value, label]}<option {value}>{label}</option>{/each}
      </select><button
        title="Направление сортировки"
        aria-label="Направление сортировки"
        onclick={() =>
          navigate({
            sort: data.query.sort.startsWith('-')
              ? data.query.sort.slice(1)
              : '-' + data.query.sort,
          })}
      >
        <Icon name="sort" /><span>{data.query.sort.startsWith('-') ? '↓' : '↑'}</span>
      </button>
    </div>
    <div class="view-switch">
      <button
        title="Карточки"
        aria-label="Карточки"
        aria-pressed={mode === 'grid'}
        class:active={mode === 'grid'}
        onclick={() => setMode('grid')}
      >
        <Icon name="grid" />
      </button><button
        title="Таблица"
        aria-label="Таблица"
        aria-pressed={mode === 'table'}
        class:active={mode === 'table'}
        onclick={() => setMode('table')}
      >
        <Icon name="table" />
      </button>
    </div>
  </div>
</section>
<div class="catalog-body">
  <aside class="filters">{@render filters()}</aside>
  <main class="catalog-main">
    {#if data.query.name}<div class="list-meta">
        <span>{formatNumber(pagination.total)} результатов</span><span>
          Поиск: {data.query.name}
        </span>
      </div>{/if}
    {#if mode === 'grid'}
      <div class="masonry">
        {#each list as card (card.id)}
          <article class="card" use:masonry class:selected={selected?.id === card.id}>
            <a
              href={cardLink(card)}
              class="card-button"
              onclick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  show(card);
                }
              }}
              aria-expanded={selected?.id === card.id}
            >
              <CardImage src={card.logo} hash={hashes[card.logo]} />
              <div class="card-body"><strong>{card.name}</strong><CardMetrics {card} /></div>
            </a>
            {#if selected?.id === card.id}<div class="inline-preview">
                {@render preview(card)}
              </div>{/if}
          </article>
        {/each}
      </div>
    {:else}
      <div class="table-heading">
        <span>
          {data.query.kind === 'game' ? 'Игра' : data.query.kind === 'modpack' ? 'Модпак' : 'Мод'}
        </span>
        <div><span>Скачивания</span><span>Размер</span></div>
      </div>
      <div class="catalog-table">
        {#each list as card (card.id)}
          <article class:selected={selected?.id === card.id}>
            <div class="table-row" class:expanded={selected?.id === card.id}>
              <img src={card.logo} loading="lazy" alt="" />
              <div class="row-title">
                <a
                  href={cardLink(card)}
                  class="row-toggle"
                  onclick={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      show(card);
                    }
                  }}
                  aria-expanded={selected?.id === card.id}
                >
                  <strong>{card.name}</strong>
                </a>{#if selected?.id === card.id}<div class="description row-full">
                    {@html card.shortHtml}
                  </div>{:else}<div class="short">
                    {card.shortDescription.replace(/\[[^\]]+\]/g, '').trim()}
                  </div>{/if}
              </div>
              <div class="row-side">
                <CardMetrics {card} table />{#if selected?.id === card.id}<a
                    class="primary row-open"
                    href={cardLink(card)}
                  >
                    Открыть <Icon name="chevron" />
                  </a>{/if}
              </div>
              <button
                type="button"
                class="row-arrow"
                onclick={() => show(card)}
                aria-label={selected?.id === card.id
                  ? 'Свернуть ' + card.name
                  : 'Раскрыть ' + card.name}
              >
                {#if selected?.id === card.id}<Icon name="close" />{:else}<Icon
                    name="chevron"
                  />{/if}
              </button>
            </div>
          </article>
        {/each}
      </div>
    {/if}
    {#if !list.length}<div class="empty">Ничего не найдено</div>{/if}
    {#if pagination.has_next}<div class="pagination" use:autoLoad={pagination.page}>
        <a
          class="load-more"
          href={pageLink(pagination.page + 1)}
          onclick={(e) => {
            e.preventDefault();
            void loadMore();
          }}
        >
          {loadingMore ? 'Загрузка…' : 'Загрузить ещё'}
        </a>{#if loadError}<span class="error-text">{loadError}</span>{/if}
      </div>{:else if list.length}<p class="empty">Вы увидели все карточки</p>{/if}
    {#if data.pagination.has_previous}<div class="pagination">
        <a href={pageLink(data.pagination.page - 1)}>← Предыдущая страница</a>
      </div>{/if}
  </main>
</div>
{#if selected}
  <div class="mobile-overlay">
    <button class="backdrop" aria-label="Закрыть просмотр" onclick={() => (selected = null)}
    ></button>
    <section class="sheet" class:full={sheetFull} aria-label="Карточка мода">
      <div
        class="sheet-grip"
        role="presentation"
        onpointerdown={sheetStart}
        onpointerup={sheetEnd}
      ></div>
      <button class="sheet-close" aria-label="Закрыть" onclick={() => (selected = null)}>
        <Icon name="close" />
      </button><img class="sheet-image" src={selected.logo} alt="" />{@render preview(selected)}
    </section>
  </div>
{/if}
{#if filterOpen}
  <div class="filter-overlay">
    <button class="backdrop" aria-label="Закрыть фильтры" onclick={() => (filterOpen = false)}
    ></button>
    <section class="sheet filter-sheet" aria-label="Фильтры">
      {@render filters()}<button class="primary" onclick={() => (filterOpen = false)}>
        Показать результаты
      </button>
    </section>
  </div>
{/if}

<style>
  @media (scripting: none) {
    .masonry {
      grid-auto-rows: auto;
      row-gap: 9px;
    }
    .masonry .card {
      grid-row-end: auto;
    }
  }
  .catalog-header {
    height: 60px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: stretch;
    gap: 14px;
    background: var(--surface);
    padding: 0 12px;
  }
  .selected-game small {
    display: block;
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
    line-height: 1.2;
  }
  .border-top {
    border-top: 1px solid var(--border);
    padding-top: 12px;
  }
  .filters .filter-head strong {
    font-size: 14px;
  }
  .filters details summary {
    font-weight: 400;
    color: var(--secondary);
  }
  .filters .check {
    color: var(--secondary);
  }
  .selected-game {
    width: 226px;
    flex-shrink: 0;
    display: flex;
    gap: 9px;
    align-items: center;
    font-size: 17px;
    font-weight: 700;
  }
  .selected-game img,
  .game-placeholder {
    width: 46px;
    height: 36px;
    border-radius: 4px;
    object-fit: cover;
  }
  .game-placeholder {
    background: var(--card);
    display: grid;
    place-items: center;
  }
  .selected-game span:nth-child(2) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
  }
  .tabs {
    display: flex;
    gap: 14px;
    margin-right: auto;
  }
  .tabs a {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 12px;
    border-bottom: 3px solid transparent;
    color: var(--muted);
  }
  .tabs .active {
    color: var(--text);
    border-color: var(--accent);
    font-weight: 700;
  }
  .catalog-controls,
  .sort,
  .view-switch {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .catalog-controls button,
  .catalog-controls select {
    height: 34px;
    padding: 5px 10px;
  }
  .sort {
    gap: 4px;
  }
  .sort select {
    min-width: 145px;
  }
  .view-switch {
    gap: 0;
  }
  .view-switch button {
    border-radius: 0;
  }
  .view-switch button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .view-switch button:last-child {
    border-radius: 0 4px 4px 0;
  }
  .view-switch .active {
    background: var(--accent);
    color: var(--accent-text);
  }
  .filter-button {
    display: none;
  }
  .catalog-body {
    display: grid;
    grid-template-columns: 238px minmax(0, 1fr);
    gap: 14px;
    padding: 0 13px 15px 0;
  }
  .filters {
    min-width: 0;
    background: var(--surface);
    border-right: 1px solid var(--border);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .filter-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 16px;
  }
  .filter-head a {
    font-size: 12px;
    color: var(--muted);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 7px;
    line-height: 1.3;
    font-size: 13px;
  }
  .check input {
    accent-color: var(--accent);
    margin: 0;
    width: 15px;
    height: 15px;
    flex: none;
  }
  .tag-search {
    width: 100%;
    padding: 6px 8px;
  }
  details summary {
    cursor: pointer;
    font-weight: 700;
    font-size: 13px;
    margin: 6px 0;
  }
  .tag-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
    padding: 3px 0;
  }
  .tag-row button {
    padding: 0 6px;
    font-size: 14px;
  }
  .tag-row .excluded {
    color: var(--danger);
    border-color: var(--danger);
  }
  .catalog-main {
    min-width: 0;
    padding-top: 10px;
  }
  .list-meta {
    display: flex;
    gap: 14px;
    color: var(--muted);
    font-size: 12px;
    margin: 0 0 8px;
  }
  .masonry {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(204px, 48%), 1fr));
    grid-auto-rows: 5px;
    column-gap: 9px;
    align-items: start;
    grid-auto-flow: row dense;
  }
  .card {
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: 4px;
    overflow: hidden;
    background: var(--card);
    align-self: start;
    grid-row-end: span 38;
  }
  .card-button {
    width: 100%;
    padding: 0;
    display: block;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 0;
  }
  .card-body {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 5px 8px 7px;
  }
  .card-body strong {
    font-size: 15px;
    line-height: 1.2;
    overflow-wrap: anywhere;
    display: block;
  }
  .selected {
    outline: 1px solid var(--focus);
    outline-offset: -1px;
  }
  .table-heading {
    display: flex;
    justify-content: space-between;
    padding: 8px 11px;
    background: var(--card);
    color: var(--muted);
    font-size: 13px;
  }
  .table-heading div {
    display: grid;
    grid-template-columns: 110px 130px;
    text-align: right;
    gap: 8px;
  }
  .catalog-table article {
    border-bottom: 1px solid var(--border);
  }
  .table-row {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 14px;
    width: 100%;
    padding: 6px 10px;
    border: 0;
    border-radius: 0;
    background: transparent;
    text-align: left;
  }
  .table-row img {
    width: 105px;
    height: 60px;
    object-fit: contain;
    border-radius: 3px;
    background: var(--surface);
    flex: none;
  }
  .row-title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .row-title strong {
    line-height: 1.1;
    font-size: 17px;
  }
  .short {
    max-height: 22px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    line-height: 22px;
    font-size: 14px;
  }
  .short :global(*) {
    display: inline !important;
  }
  .short :global(img) {
    height: 18px;
    width: auto;
    vertical-align: middle;
  }
  .inline-preview {
    padding: 12px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  .preview-content {
    display: grid;
    gap: 14px;
  }
  .preview-meta {
    display: flex;
    gap: 9px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 12px;
  }
  .preview-meta span {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .preview-content .description {
    max-height: 340px;
    overflow: auto;
  }
  .preview-content .primary {
    justify-self: start;
  }
  .pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin: 20px 0;
    color: var(--muted);
  }
  .mobile-overlay,
  .filter-overlay {
    display: none;
  }
  @media (max-width: 760px) {
    .catalog-header {
      height: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0;
      padding: 0 12px;
    }
    .selected-game {
      width: auto;
      height: 56px;
      font-size: 16px;
    }
    .selected-game img,
    .game-placeholder {
      width: 36px;
      height: 30px;
    }
    .tabs {
      gap: 3px;
      margin: 0;
    }
    .tabs a {
      padding: 0 8px;
      font-size: 13px;
    }
    .catalog-controls {
      grid-column: 1/-1;
      justify-content: space-between;
      padding: 7px 0;
      border-top: 1px solid var(--border);
      gap: 5px;
    }
    .filter-button {
      display: flex;
    }
    .sort {
      margin-left: auto;
    }
    .sort select {
      min-width: 0;
      max-width: 126px;
    }
    .catalog-body {
      display: block;
      padding: 0 9px;
    }
    .filters {
      display: none;
    }
    .masonry {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 7px;
    }
    .inline-preview {
      display: none;
    }
    .table-row {
      gap: 9px;
      padding: 7px 4px;
    }
    .table-row img {
      width: 84px;
      height: 50px;
    }
    .table-heading div {
      display: none;
    }
    .row-title strong {
      font-size: 15px;
    }
    .mobile-overlay,
    .filter-overlay {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 50;
    }
    .backdrop {
      position: absolute;
      inset: 0;
      border: 0;
      background: #0009;
      width: 100%;
      height: 100%;
      border-radius: 0;
    }
    .sheet {
      position: absolute;
      inset: auto 0 0;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 15px 15px 0 0;
      max-height: 88dvh;
      overflow: auto;
      padding: 17px 14px 22px;
      display: grid;
      gap: 12px;
    }
    .sheet-grip {
      height: 7px;
      width: 45px;
      border-radius: 9px;
      background: var(--muted);
      justify-self: center;
      touch-action: none;
    }
    .sheet.full {
      height: 88dvh;
    }
    .sheet-close {
      position: absolute;
      right: 9px;
      top: 10px;
      width: 30px;
      height: 30px;
      padding: 0;
    }
    .sheet-image {
      max-height: 210px;
      width: 100%;
      object-fit: contain;
      border-radius: 4px;
    }
    .filter-sheet > button.primary {
      margin-top: 12px;
    }
    .filter-sheet .tag-row {
      padding: 5px 0;
    }
    .pagination {
      font-size: 12px;
      gap: 6px;
    }
  }
  .table-row {
    gap: 12px;
    padding: 6px 7px;
    min-height: 54px;
  }
  .table-row > img {
    width: 80px;
    height: 45px;
  }
  .table-row.expanded {
    align-items: flex-start;
    background: var(--card);
    padding: 11px 9px;
    min-height: 115px;
  }
  .table-row.expanded > img {
    width: 105px;
    height: 60px;
  }
  .row-toggle {
    display: block;
    text-align: left;
    background: transparent;
    border: 0;
    padding: 0;
    font-size: 15px;
    justify-content: flex-start;
  }
  .row-toggle:hover {
    background: transparent;
    text-decoration: underline;
  }
  .row-title strong {
    font-size: 15px;
  }
  .row-title .short {
    color: var(--muted);
  }
  .row-full {
    max-height: 275px;
    overflow: auto;
  }
  .row-full :global(img) {
    max-width: 100%;
    height: auto;
  }
  .row-side {
    display: grid;
    align-content: center;
    gap: 10px;
    align-self: stretch;
  }
  .row-open {
    margin-left: auto;
    width: 100%;
    font-size: 13px;
  }
  .row-arrow {
    border: 0;
    background: transparent;
    padding: 4px;
    align-self: center;
    color: var(--muted);
  }
  .expanded .row-arrow {
    align-self: flex-start;
  }
  .table-heading div {
    padding-right: 34px;
  }
  .backdrop:hover:enabled {
    background: #0009;
  }
  .catalog-main {
    padding-top: 12px;
  }
  .card-button:hover {
    text-decoration: none;
    background: var(--control);
  }
  .load-more {
    padding: 9px 16px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--surface);
  }
  @media (max-width: 760px) {
    .catalog-header {
      gap: 0;
    }
    .selected-game {
      height: 45px;
    }
    .catalog-controls {
      padding: 5px 0;
    }
    .sort select {
      max-width: 100px;
    }
    .sort button {
      padding: 4px 5px;
    }
    .sort button span {
      display: none;
    }
    .filter-button {
      padding: 5px 7px !important;
    }
    .catalog-main {
      padding-top: 5px;
    }
    .table-row.expanded > img,
    .table-row > img {
      width: 74px;
      height: 44px;
    }
    .row-side,
    .row-full {
      display: none;
    }
    .table-row.expanded {
      min-height: 54px;
      padding: 6px 7px;
    }
    .row-arrow {
      margin-left: auto;
    }
    .row-title {
      max-width: calc(100% - 115px);
    }
  }
</style>
