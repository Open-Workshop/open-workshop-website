<script lang="ts">
  import type { CatalogCard, CatalogKind, M } from '#lib/api/types.ts';
  import { formatNumber, formatSize } from '#lib/format.ts';
  import { page } from '$app/state';
  import { goto, snapshot } from '$app/navigation';
  import { onMount, untrack, tick } from 'svelte';
  import { navigating } from '$app/state';
  import { plural } from '#lib/format.ts';
  import { shortText } from '#lib/description-codec.js';
  import Icon from '#lib/ui/Icon.svelte';
  import { slidingIndicator } from '#lib/ui/tabs.ts';
  import CardMetrics from './CardMetrics.svelte';
  import RangeFilter from './RangeFilter.svelte';
  import { scrollCatalog } from './scroll';
  import FilterOptions from './FilterOptions.svelte';
  import { PAGE_SIZE } from './query';
  import CardImage from './CardImage.svelte';
  import { fetchBlurhashes, type Hash } from './blurhash-client';
  import type { PublicConfig } from '#lib/config.ts';
  import { fallbackImage } from '#lib/config.ts';
  import type { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  type Data = Awaited<ReturnType<typeof fetchCatalog>> &
    Awaited<ReturnType<typeof fetchCatalogFilters>>;
  let { data }: { data: Data & { config: PublicConfig } } = $props();
  let mode = $state<'grid' | 'table'>('grid');
  let selected = $state<CatalogCard | null>(null);
  let filterOpen = $state(false);
  let mobile = $state(false);
  let previewDialog = $state<HTMLDialogElement>();
  let filterDialog = $state<HTMLDialogElement>();
  let filterButton: HTMLButtonElement;
  let previewTrigger: HTMLElement | null = null;
  let isNavigating = $derived(
    Boolean(navigating.to && navigating.to.url.pathname === page.url.pathname),
  );
  $effect(() => {
    if (mobile && selected && previewDialog && !previewDialog.open) previewDialog.showModal();
  });
  $effect(() => {
    if (filterOpen && filterDialog && !filterDialog.open) filterDialog.showModal();
  });
  function closePreview() {
    selected = null;
    previewTrigger?.focus({ preventScroll: true });
  }
  function closeFilters() {
    filterOpen = false;
    filterButton?.focus({ preventScroll: true });
  }
  let extra = $state<CatalogCard[]>([]);
  let extraPagination = $state<Data['pagination'] | null>(null);
  let loadingMore = $state(false);
  let dependencyOptions = $state<Record<number, { name: string; logo?: string }>>({});
  $effect(() => {
    for (const entry of data.dependencyOptions) dependencyOptions[entry.id] = entry;
  });
  let loadError = $state('');
  let generation = 0;
  let previousItems = untrack(() => data.items);
  let previousQuery = untrack(() => JSON.stringify(data.query));
  $effect(() => {
    if (previousItems === data.items) return;
    previousItems = data.items;
    const query = JSON.stringify(data.query);
    if (query === previousQuery) {
      if (selected)
        selected = [...data.items, ...extra].find((card) => card.id === selected?.id) ?? null;
      return;
    }
    previousQuery = query;
    generation++;
    extra = [];
    extraPagination = null;
    loadingMore = false;
    loadError = '';
    selected = null;
  });
  let catalogMain: HTMLElement;
  let catalogHeader: HTMLElement;
  let filterRail: HTMLElement;
  let filterPanel: HTMLElement;
  function captureAnchor() {
    const cards = [...(catalogMain?.querySelectorAll<HTMLElement>('[data-card-id]') ?? [])];
    const card =
      cards.find((node) => Number(node.dataset.cardId) === selected?.id) ??
      cards.find((node) => node.getBoundingClientRect().bottom > 66);
    return card ? { id: Number(card.dataset.cardId), top: card.getBoundingClientRect().top } : null;
  }
  async function restoreAnchor(anchor: { id: number; top: number } | null) {
    if (!anchor) return;
    await tick();
    const node = catalogMain?.querySelector<HTMLElement>('[data-card-id="' + anchor.id + '"]');
    if (!node) return;
    const adjust = () => {
      if (node.isConnected) window.scrollBy(0, node.getBoundingClientRect().top - anchor.top);
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(adjust);
    });
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      observer.disconnect();
      clearTimeout(timer);
      window.removeEventListener('pointerdown', cancel);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
    };
    const observer = new ResizeObserver(adjust);
    observer.observe(catalogMain);
    window.addEventListener('pointerdown', cancel, { once: true });
    window.addEventListener('wheel', cancel, { once: true });
    window.addEventListener('touchstart', cancel, { once: true });
    timer = setTimeout(cancel, 800);
  }
  snapshot({
    capture: () => ({
      extra: $state.snapshot(extra),
      pagination: $state.snapshot(extraPagination),
      selected: selected?.id ?? null,
      anchor: captureAnchor(),
      mode,
    }),
    restore: (saved) => {
      filterOpen = false;
      previousItems = data.items;
      previousQuery = JSON.stringify(data.query);
      extra = saved.extra;
      extraPagination = saved.pagination;
      mode = saved.mode;
      selected = [...data.items, ...extra].find((card) => card.id === saved.selected) ?? null;
      void restoreAnchor(saved.anchor);
    },
  });
  let pagination = $derived(extraPagination ?? data.pagination);
  let list = $derived([...data.items, ...extra]);
  let placeholders = $derived(
    loadingMore
      ? Math.min(
          PAGE_SIZE,
          Math.max(0, pagination.total - (pagination.page + 1) * pagination.page_size),
        )
      : 0,
  );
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
                ['file_updated_at', 'Новые файлы'],
                ['size_direct', 'Размер архива'],
                ['size_torrent', 'Размер торрента'],
                ['size_unpacked', 'Вес мода'],
                ['dependents_count', 'Число плагинов'],
              ]
            : []),
        ],
  );
  let currentSort = $derived(
    (navigating.to?.url.pathname === page.url.pathname
      ? navigating.to.url.searchParams.get('sort')
      : null) ?? data.query.sort,
  );
  let independent = $derived(
    navigating.to?.url.pathname === page.url.pathname
      ? navigating.to.url.searchParams.get('independents') === 'yes' ||
          navigating.to.url.searchParams.get('depen') === 'yes'
      : data.query.independent,
  );
  function navigate(values: Record<string, string | number | null | undefined>, reset = true) {
    const url = new URL(page.url.href);
    if (reset) url.searchParams.delete('page');
    for (const [key, value] of Object.entries(values)) {
      if (value === null || value === undefined || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, String(value));
    }
    selected = null;
    void goto(url, { reset: false });
  }
  function kindLink(kind: CatalogKind) {
    const params = new URLSearchParams({ kind });
    if (data.query.name) params.set('name', data.query.name);
    if (kind !== 'game' && data.query.game) params.set('game', String(data.query.game));
    if (data.query.author && kind !== 'game') params.set('author_id', String(data.query.author));
    if (data.query.author && page.url.pathname.startsWith('/user/') && kind !== 'game') {
      params.delete('author_id');
      return (
        '/user/' + data.query.author + '/' + (kind === 'mod' ? 'mods' : 'modpacks') + '?' + params
      );
    }
    return '/?' + params;
  }
  function resetLink(clearSearch = false) {
    const url = new URL(page.url.href);
    for (const key of [...url.searchParams.keys()]) {
      if (
        ![
          'kind',
          'game',
          'game_id',
          'author_id',
          'user',
          'name',
          'sort',
          'catalog_kind',
          'sgame',
        ].includes(key)
      )
        url.searchParams.delete(key);
    }
    if (clearSearch) url.searchParams.delete('name');
    return url.pathname + url.search;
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
    if (loadingMore || isNavigating || !pagination.has_next) return;
    loadingMore = true;
    loadError = '';
    const current = generation;
    const url = new URL('/api/catalog', page.url.href);
    url.search = page.url.search;
    url.searchParams.set('kind', data.query.kind);
    if (data.query.author) url.searchParams.set('author_id', String(data.query.author));
    url.searchParams.set('page', String(pagination.page + 1));
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(data.config.requestTimeoutMs),
      });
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
    const adding = !values.includes(id);
    const changes: Record<string, string> = {
      [key]: (adding ? [...values, id] : values.filter((v) => v !== id)).join(','),
    };
    if (adding && key === 'tags')
      changes.excluded_tags = data.query.excludedTags.filter((v) => v !== id).join(',');
    if (adding && key === 'excluded_tags')
      changes.tags = data.query.tags.filter((v) => v !== id).join(',');
    if (adding && key === 'dependencies')
      changes.excluded_dependencies = data.query.excludedDependencies
        .filter((v) => v !== id)
        .join(',');
    if (adding && key === 'excluded_dependencies')
      changes.dependencies = data.query.dependencies.filter((v) => v !== id).join(',');
    navigate(changes);
  }
  function selectDependency(key: string, entry: { id: number; name: string; logo?: string }, values: number[]) {
    dependencyOptions[entry.id] = entry;
    toggleList(key, entry.id, values);
  }
  function setMode(value: 'grid' | 'table') {
    mode = value;
    selected = null;
    localStorage.setItem('ow-catalog-mode', value);
  }
  onMount(() => {
    mode = localStorage.getItem('ow-catalog-mode') === 'table' ? 'table' : 'grid';
    const mq = window.matchMedia('(max-width: 912px)');
    const update = () => {
      mobile = mq.matches;
      if (!mobile) filterOpen = false;
    };
    update();
    mq.addEventListener('change', update);
    const stopScroll = scrollCatalog(catalogHeader, filterPanel, filterRail);
    return () => {
      mq.removeEventListener('change', update);
      stopScroll();
    };
  });
  // Keep the original reading order while placing each card into the shortest
  // available track after the natural image dimensions have been measured.
  function masonry(node: HTMLElement) {
    const measure = () => {
      node.style.gridRowEnd = 'span ' + Math.ceil((node.offsetHeight + 9) / 5);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  function placePreview(node: HTMLElement) {
    const parent = node.parentElement!;
    function measure() {
      const rect = parent.getBoundingClientRect();
      const top = Math.max(
        catalogHeader.getBoundingClientRect().bottom,
        document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0,
      );
      const bottomSpace = window.innerHeight - rect.bottom;
      const topSpace = rect.top - Math.max(0, top);
      const above = bottomSpace < 180 && topSpace > bottomSpace;
      node.classList.toggle('above', above);
      node.style.maxHeight =
        Math.max(
          100,
          (above ? topSpace : bottomSpace) /
            (Number(getComputedStyle(document.documentElement).zoom) || 1) -
            6,
        ) + 'px';
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return {
      destroy: () => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
        window.removeEventListener('scroll', measure);
      },
    };
  }
  function show(card: CatalogCard, trigger?: EventTarget | null) {
    previewTrigger = trigger instanceof HTMLElement ? trigger : null;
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
      else closePreview();
    }
  }
</script>

{#snippet filters()}
  <div class="filter-head">
    <strong>Фильтры</strong><a href={resetLink()}>Сбросить</a>
    {#if filterOpen}<button
        class="filter-close"
        aria-label="Закрыть фильтры"
        onclick={closeFilters}
      >
        <Icon name="close" />
      </button>{/if}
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
    <select
      aria-label="Контент 18+"
      value={data.query.adult}
      onchange={(e) => navigate({ adult: e.currentTarget.value })}
    >
      <option value={0}>Без 18+</option><option value={-1}>Без и с 18+</option><option value={1}>
        Только 18+
      </option>
    </select>
    {#if data.query.author}<label class="check">
        <input
          type="checkbox"
          checked={data.query.showNotPublic}
          onchange={(e) => navigate({ show_not_public: String(e.currentTarget.checked) })}
        />Включить закрытые
      </label>{/if}
    {#if data.query.kind === 'mod'}
      {#each [{ key: 'size_direct', label: 'Вес архива', min: data.query.directMin, max: data.query.directMax, range: data.feed?.size_direct }, { key: 'size_torrent', label: 'Через торрент', min: data.query.torrentMin, max: data.query.torrentMax, range: data.feed?.size_torrent }, { key: 'size_unpacked', label: 'Вес мода', min: data.query.unpackedMin, max: data.query.unpackedMax, range: data.feed?.size_unpacked }] as range}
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
          checked={independent}
          onchange={(e) =>
            navigate({ independents: e.currentTarget.checked ? 'yes' : null, depen: null })}
        />Независимые моды
      </label>
      <FilterOptions
        config={data.config}
        kind="mod"
        gameId={data.query.game}
        actions={[
          {
            label: 'Требовать зависимость',
            icon: 'plus',
            active: (id) => data.query.dependencies.includes(id),
            disabled: independent,
            run: (entry) => selectDependency('dependencies', entry, data.query.dependencies),
          },
          {
            label: 'Исключить зависимость',
            icon: 'minus',
            active: (id) => data.query.excludedDependencies.includes(id),
            disabled: independent,
            danger: true,
            run: (entry) =>
              selectDependency('excluded_dependencies', entry, data.query.excludedDependencies),
          },
          {
            label: 'Исключить конфликтующие моды',
            icon: 'conflict',
            active: (id) => data.query.excludedConflicts.includes(id),
            danger: true,
            run: (entry) =>
              selectDependency('excluded_conflicts', entry, data.query.excludedConflicts),
          },
        ]}
      />
      {#if data.query.dependencies.length || data.query.excludedDependencies.length || data.query.excludedConflicts.length}
        <div class="chosen-filters">
          {#each [{ key: 'dependencies', label: 'Зависимость', icon: 'plus', ids: data.query.dependencies }, { key: 'excluded_dependencies', label: 'Без зависимости', icon: 'minus', ids: data.query.excludedDependencies }, { key: 'excluded_conflicts', label: 'Без конфликта', icon: 'conflict', ids: data.query.excludedConflicts }] as filter (filter.key)}
            {#each filter.ids as id (id)}
              <div
                class="chosen-filter"
                class:disabled={independent && filter.key !== 'excluded_conflicts'}
                class:excluded={filter.key !== 'dependencies'}
              >
                <img
                  class="chosen-logo"
                  src={dependencyOptions[id]?.logo || fallbackImage}
                  alt=""
                  onerror={(event) => {
                    if (event.currentTarget.getAttribute('src') !== fallbackImage)
                      event.currentTarget.setAttribute('src', fallbackImage);
                  }}
                />
                <div class="chosen-content">
                  <span>{dependencyOptions[id]?.name ?? '#' + id}</span>
                  <small><Icon name={filter.icon} size={12} />{filter.label}</small>
                </div>
                <button
                  type="button"
                  title={'Снять фильтр: ' + (dependencyOptions[id]?.name ?? '#' + id)}
                  aria-label={'Снять фильтр «' + filter.label + '»: ' + (dependencyOptions[id]?.name ?? '#' + id)}
                  disabled={independent && filter.key !== 'excluded_conflicts'}
                  onclick={() => toggleList(filter.key, id, filter.ids)}
                ><Icon name="close" size={14} /></button>
              </div>
            {/each}
          {/each}
        </div>
      {/if}
    {/if}
    <div class="filter-head"><strong>Теги</strong></div>
    {#if data.game}
      <FilterOptions
        config={data.config}
        kind="tag"
        gameId={data.query.game}
        initial={data.tags}
        actions={[
          {
            label: 'Включить',
            icon: 'plus',
            active: (id) => data.query.tags.includes(id),
            run: (entry) => toggleList('tags', entry.id, data.query.tags),
          },
          {
            label: 'Исключить',
            icon: 'minus',
            active: (id) => data.query.excludedTags.includes(id),
            danger: true,
            run: (entry) => toggleList('excluded_tags', entry.id, data.query.excludedTags),
          },
        ]}
      />
    {:else}<p class="muted">Выберите игру, чтобы увидеть её теги.</p>{/if}
  {/if}
{/snippet}
{#snippet preview(card: CatalogCard)}
  <div class="preview-content">
    {#if mobile}<div>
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
      </div>{/if}
    <div class="description">{@html card.shortHtml || '<p>Описание отсутствует.</p>'}</div>
    <a class="primary" href={cardLink(card)}>
      {card.kind === 'game' ? 'К каталогу игры' : 'Подробнее'}<Icon name="chevron" />
    </a>{#if card.kind === 'game'}<a class="game-detail-link" href={'/game/' + card.id}>
        Об игре <Icon name="chevron" />
      </a>{/if}
  </div>
{/snippet}
<svelte:window
  onpointerdown={(e) => {
    if (
      selected &&
      !mobile &&
      e.target instanceof Element &&
      !e.target.closest('[data-card-id], .inline-preview')
    )
      closePreview();
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape' && !mobile && selected && !e.defaultPrevented) closePreview();
  }}
/>
<section class="catalog-header" bind:this={catalogHeader}>
  <a class="selected-game" href="/?kind=game">
    {#if data.game}<img src={data.game.logo} alt="" /><span>
        {data.game.name}<small>К выбору игры</small>
      </span>{:else}<span class="game-placeholder"><Icon name="grid" /></span><span>
        Все игры<small>Выбрать игру</small>
      </span>{/if}
  </a>
  <nav class="tabs sliding-tabs" aria-label="Каталог" use:slidingIndicator={data.query.kind}>
    <a href={kindLink('mod')} class:active={data.query.kind === 'mod'}>Моды</a>
    <a href={kindLink('modpack')} class:active={data.query.kind === 'modpack'}>Модпаки</a>
    <a href={kindLink('game')} class:active={data.query.kind === 'game'}>Игры</a>
  </nav>
  <div class="catalog-controls">
    <button class="filter-button" bind:this={filterButton} onclick={() => (filterOpen = true)}>
      <Icon name="filter" />Фильтры
    </button>
    <div class="sort">
      <select
        aria-label="Сортировка"
        value={data.query.sort.replace(/^-/, '')}
        onchange={(e) =>
          navigate({ sort: (e.currentTarget.value === 'name' ? '' : '-') + e.currentTarget.value })}
      >
        {#each sortOptions as [value, label]}<option {value}>{label}</option>{/each}
      </select><button
        title={currentSort.startsWith('-')
          ? 'По убыванию — изменить на возрастание'
          : 'По возрастанию — изменить на убывание'}
        aria-label={currentSort.startsWith('-')
          ? 'По убыванию — изменить на возрастание'
          : 'По возрастанию — изменить на убывание'}
        onclick={() =>
          navigate({
            sort: currentSort.startsWith('-') ? currentSort.slice(1) : '-' + currentSort,
          })}
      >
        <Icon name={currentSort.startsWith('-') ? 'sort-desc' : 'sort-asc'} />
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
  <aside class="filters" bind:this={filterRail}>
    <div class="filter-panel" bind:this={filterPanel}>{@render filters()}</div>
  </aside>
  <main
    bind:this={catalogMain}
    class="catalog-main"
    aria-busy={isNavigating}
    class:loading={isNavigating}
  >
    {#if data.query.name}<div class="list-meta">
        <span>
          {formatNumber(pagination.total)}
          {plural(pagination.total, 'результат', 'результата', 'результатов')}
        </span><span>
          Поиск: {data.query.name}
        </span>
      </div>{/if}
    {#if mode === 'grid'}
      <div class="masonry">
        {#each list as card (card.id)}
          <article
            data-card-id={card.id}
            class="card"
            use:masonry
            class:selected={selected?.id === card.id}
          >
            <a
              href={cardLink(card)}
              class="card-button"
              onclick={(e) => {
                if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  show(card, e.currentTarget);
                }
              }}
              aria-expanded={selected?.id === card.id}
            >
              <CardImage src={card.logo} hash={hashes[card.logo]} />
              <div class="card-body"><strong>{card.name}</strong><CardMetrics {card} /></div>
            </a>
            {#if selected?.id === card.id && !mobile}<div class="inline-preview" use:placePreview>
                {@render preview(card)}
              </div>{/if}
          </article>
        {/each}
        {#each Array.from({ length: placeholders }) as _, index (index)}<article
            class="card skeleton-card"
            use:masonry
            aria-hidden="true"
          >
            <div class="skeleton-media skeleton-shimmer"></div>
            <div class="card-body">
              <span class="skeleton-title skeleton-shimmer"></span>
              <div class="skeleton-metrics">
                <span class="skeleton-shimmer"></span><span class="skeleton-shimmer"></span><span
                  class="skeleton-shimmer"
                ></span>
              </div>
            </div>
          </article>{/each}
      </div>
    {:else}
      <div class="table-heading">
        <span>
          {data.query.kind === 'game' ? 'Игра' : data.query.kind === 'modpack' ? 'Модпак' : 'Мод'}
        </span>
        <div>
          <span>Скачивания</span><span>
            {data.query.kind === 'game'
              ? 'Моды'
              : data.query.kind === 'modpack'
                ? 'Рейтинг'
                : 'Размер'}
          </span>
        </div>
      </div>
      <div class="catalog-table">
        {#each list as card (card.id)}
          <article data-card-id={card.id} class:selected={selected?.id === card.id}>
            <div class="table-row">
              <div class="row-image"><CardImage src={card.logo} hash={hashes[card.logo]} /></div>
              <div class="row-title">
                <a
                  href={cardLink(card)}
                  class="row-toggle"
                  onclick={(e) => {
                    if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      show(card, e.currentTarget);
                    }
                  }}
                  aria-expanded={selected?.id === card.id}
                >
                  <strong>{card.name}</strong>
                </a>
                <div class="short">{shortText(card.shortDescription)}</div>
              </div>
              <div class="row-side">
                <CardMetrics {card} table />
              </div>
              <button
                type="button"
                class="row-arrow"
                onclick={(e) => show(card, e.currentTarget)}
                aria-label={selected?.id === card.id
                  ? 'Свернуть ' + card.name
                  : 'Раскрыть ' + card.name}
              >
                {#if selected?.id === card.id}<Icon name="close" />{:else}<Icon
                    name="chevron"
                  />{/if}
              </button>
            </div>
            {#if selected?.id === card.id && !mobile}<div
                class="inline-preview table-preview row-full"
                use:placePreview
              >
                {@render preview(card)}
              </div>{/if}
          </article>
        {/each}
        {#each Array.from({ length: placeholders }) as _, index (index)}<div
            class="table-row skeleton-row"
            aria-hidden="true"
          >
            <span class="skeleton-thumb skeleton-shimmer"></span>
            <div class="row-title">
              <span class="skeleton-title skeleton-shimmer"></span><span
                class="skeleton-line skeleton-shimmer"
              ></span>
            </div>
          </div>{/each}
      </div>
    {/if}
    {#if !list.length && !isNavigating}<div class="empty stack">
        <strong>Ничего не найдено</strong>
        {#if data.query.name}<div class="empty-links">
            {#each [['mod', 'Искать в модах'], ['modpack', 'Искать в модпаках'], ['game', 'Искать в играх']] as [kind, label]}{#if kind !== data.query.kind}<a
                  href={kindLink(kind as CatalogKind)}
                >
                  {label}
                </a>{/if}{/each}
          </div>{/if}
        <a href={resetLink(true)}>
          {data.query.name ? 'Очистить поиск и фильтры' : 'Сбросить фильтры'}
        </a>
      </div>{/if}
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
{#if mobile && selected}
  <dialog
    class="sheet-dialog"
    bind:this={previewDialog}
    oncancel={closePreview}
    onclick={(e) => {
      if (e.target === e.currentTarget) closePreview();
    }}
    aria-label="Просмотр карточки"
  >
    <section class="sheet" class:full={sheetFull}>
      <div
        class="sheet-grip"
        role="presentation"
        onpointerdown={sheetStart}
        onpointerup={sheetEnd}
      ></div>
      <button class="sheet-close" aria-label="Закрыть" onclick={closePreview}>
        <Icon name="close" />
      </button>
      <img class="sheet-image" src={selected.logo} alt="" />{@render preview(selected)}
    </section>
  </dialog>
{/if}
{#if filterOpen}
  <dialog
    class="sheet-dialog"
    bind:this={filterDialog}
    oncancel={closeFilters}
    onclick={(e) => {
      if (e.target === e.currentTarget) closeFilters();
    }}
    aria-label="Фильтры"
  >
    <section class="sheet filter-sheet">
      {@render filters()}
      <div class="filter-actions">
        <button class="primary" onclick={closeFilters}>Показать результаты</button>
      </div>
    </section>
  </dialog>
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
    position: sticky;
    top: var(--catalog-header-top, 54px);
    z-index: 19;
    transition: top 160ms ease;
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
    object-fit: contain;
  }
  .selected-game img {
    width: auto;
    max-width: 90px;
    flex: none;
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
    border-bottom: 0;
    color: var(--muted);
  }
  .tabs .active {
    color: var(--text);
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
    overflow-anchor: none;
    background: var(--surface);
    border-right: 1px solid var(--border);
  }
  .filter-panel {
    position: sticky;
    top: var(--filter-top, 54px);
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
    color: var(--link);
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
  .catalog-main .empty.stack {
    align-items: center;
  }
  .catalog-main .empty.stack > a {
    display: inline-flex;
    padding: 8px 14px;
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .catalog-main .empty.stack > a:hover {
    background: var(--control);
  }
  .empty-links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  .empty-links a {
    padding: 5px 8px;
    color: var(--focus);
  }
  .catalog-main.loading {
    opacity: 0.6;
  }
  .catalog-main {
    transition: opacity 160ms ease;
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
    transition:
      border-color 140ms ease,
      box-shadow 140ms ease;
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: 4px;
    position: relative;
    background: var(--card);
    align-self: start;
    grid-row-end: span 38;
  }
  .skeleton-card {
    pointer-events: none;
  }
  .skeleton-media {
    aspect-ratio: 518/281;
  }
  .skeleton-title {
    display: block;
    height: 15px;
    width: 76%;
    margin: 4px 0;
    border-radius: 4px;
  }
  .skeleton-metrics {
    display: flex;
    gap: 8px;
  }
  .skeleton-metrics span {
    display: block;
    width: 28%;
    height: 12px;
    border-radius: 4px;
  }
  .skeleton-thumb {
    width: 80px;
    height: 45px;
    flex: none;
    border-radius: 3px;
  }
  .skeleton-line {
    height: 11px;
    width: 90%;
    border-radius: 3px;
  }
  .skeleton-row {
    border-bottom: 1px solid var(--border);
  }
  .card:hover {
    border-color: var(--muted);
  }
  .card-button {
    color: var(--text);
    width: 100%;
    padding: 0;
    display: block;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 3px;
    overflow: hidden;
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
    position: relative;
    z-index: 12;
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
    position: relative;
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
    position: absolute;
    overflow: auto;
    overscroll-behavior: contain;
    z-index: 13;
    top: 100%;
    left: -1px;
    right: -1px;
    padding: 12px;
    border: 1px solid var(--focus);
    border-radius: 0 0 5px 5px;
    background: var(--card);
    box-shadow: 0 12px 24px #0007;
  }
  .inline-preview:global(.above) {
    top: auto;
    bottom: 100%;
    border-radius: 5px 5px 0 0;
  }
  .table-preview {
    width: min(600px, 100%);
    left: 0;
    right: auto;
  }
  .chosen-filters {
    display: grid;
    gap: 4px;
  }
  .chosen-filter {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 5px 5px 6px;
    border: 1px solid var(--border);
    border-left: 2px solid var(--success);
    border-radius: 4px;
    background: var(--card);
  }
  .chosen-filter.excluded {
    border-left-color: var(--danger);
  }
  .chosen-logo {
    flex: none;
    width: 42px;
    height: 34px;
    object-fit: contain;
    border-radius: 3px;
    background: var(--background) url('/assets/images/image-not-found.webp') center / contain no-repeat;
  }
  .chosen-content {
    flex: 1;
    min-width: 0;
    font-size: 13px;
    line-height: 1.25;
  }
  .chosen-content small {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 3px;
    color: var(--success);
    font-size: 11px;
  }
  .chosen-filter.excluded small {
    color: var(--danger);
  }
  .chosen-filter button {
    flex: none;
    width: 25px;
    height: 25px;
    padding: 0;
    color: var(--secondary);
    background: transparent;
    border-color: transparent;
  }
  .chosen-filter button:hover:enabled {
    border-color: var(--line);
    background: var(--control);
  }
  .chosen-filter.disabled {
    opacity: 0.45;
    border-left-color: var(--muted);
    background: transparent;
  }
  .chosen-filter.disabled small {
    color: var(--muted);
  }
  .chosen-filter.disabled button {
    opacity: 1;
    cursor: not-allowed;
  }

  .preview-content {
    animation: preview-in 150ms ease-out;
    display: grid;
    gap: 14px;
  }
  @keyframes preview-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
    to {
      opacity: 1;
      transform: none;
    }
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
  .game-detail-link {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 4px;
    color: var(--focus);
  }
  .pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin: 20px 0;
    color: var(--muted);
  }
  .sheet-dialog {
    border: 0;
    padding: 0;
    margin: auto 0 0;
    background: transparent;
    color: inherit;
    width: 100%;
    max-width: none;
    max-height: calc(90dvh / 1.2);
    overflow: visible;
  }
  .sheet-dialog::backdrop {
    background: #0009;
  }
  .filter-actions {
    position: sticky;
    bottom: 0;
    background: var(--surface);
    padding: 10px 0;
  }
  .filter-actions button {
    width: 100%;
  }
  .filter-close {
    margin-left: auto;
    padding: 5px;
  }
  .filters .filter-close {
    display: none;
  }
  .sheet-dialog .filter-head:first-child {
    position: sticky;
    top: 0;
    background: var(--surface);
    padding: 8px 0;
    z-index: 12;
  }

  @media (max-width: 912px) {
    .catalog-header {
      height: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0;
      padding: 0 12px;
    }
    .selected-game {
      grid-column: 1;
      min-width: 0;
      width: auto;
      height: 56px;
      font-size: 16px;
    }
    .selected-game img,
    .game-placeholder {
      width: 36px;
      height: 30px;
    }
    .selected-game img {
      width: auto;
      max-width: 56px;
    }
    .tabs {
      grid-column: 1/-1;
      gap: 3px;
      min-height: 36px;
      margin: 0;
    }
    .tabs a {
      padding: 0 8px;
      font-size: 13px;
    }
    .catalog-controls {
      display: contents;
      flex-wrap: wrap;
      grid-column: 1/-1;
      justify-content: space-between;
      padding: 7px 0;
      border-top: 1px solid var(--border);
      gap: 5px;
    }
    .filter-button {
      display: flex;
      grid-row: 3;
      grid-column: 2;
      align-self: center;
      justify-self: end;
      margin: 5px 0;
    }
    .view-switch {
      grid-column: 2;
      grid-row: 1;
      justify-self: end;
      align-self: center;
    }
    .sort {
      grid-row: 3;
      grid-column: 1;
      min-width: 0;
      margin: 5px 5px 5px 0;
    }

    .sort select {
      padding-inline: 5px 16px;
      font-size: 13px;
      min-width: 0;
      flex: 1;
      width: 100%;
      max-width: none;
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
    .table-heading div {
      display: none;
    }
    .row-title strong {
      font-size: 15px;
    }
    .sheet {
      position: relative;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 15px 15px 0 0;
      max-height: calc(88dvh / 1.2);
      overflow: auto;
      padding: 17px 14px 22px;
      display: grid;
      gap: 12px;
    }
    .filter-sheet {
      height: calc(88dvh / 1.2);
      align-content: start;
      overflow-anchor: none;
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
      height: calc(88dvh / 1.2);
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
  .row-image {
    width: 80px;
    height: 45px;
    flex: none;
    overflow: hidden;
    border-radius: 3px;
  }
  .row-image :global(.media) {
    min-height: 0;
    height: 100%;
  }
  .row-image :global(img) {
    height: 100%;
    width: 100%;
    object-fit: contain;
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
    background: var(--control);
    text-decoration: none;
  }
  .row-title strong {
    font-size: 15px;
  }
  .row-title .short {
    color: var(--muted);
  }
  .row-full {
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
  .row-arrow {
    border: 0;
    background: transparent;
    padding: 4px;
    align-self: center;
    color: var(--muted);
  }
  .table-heading div {
    padding-right: 34px;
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
  @media (max-width: 912px) {
    .catalog-header {
      gap: 0;
    }
    .selected-game {
      height: 45px;
    }
    .catalog-controls {
      padding: 5px 0;
    }

    .sort button {
      padding: 4px 5px;
    }

    .filter-button {
      padding: 5px 7px !important;
    }
    .catalog-main {
      padding-top: 5px;
    }
    .row-image {
      width: 74px;
      height: 44px;
    }
    .row-side,
    .row-full {
      display: none;
    }
    .row-arrow {
      margin-left: auto;
    }
    .row-title {
      max-width: none;
    }
  }
</style>
