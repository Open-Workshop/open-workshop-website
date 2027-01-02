<script lang="ts">
  import { relationLabel } from './empty.ts';
  import AgeConfirmation from '#lib/ui/AgeConfirmation.svelte';
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { canShowAdult } from '#lib/age.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard, CatalogKind, M, Session } from '#lib/api/types.ts';
  import EmptyCatalog from './EmptyCatalog.svelte';
  import { page } from '$app/state';
  import { goto, snapshot, invalidateAll } from '$app/navigation';
  import { onDestroy, onMount, untrack, tick, type Snippet } from 'svelte';
  import { navigating } from '$app/state';
  import Icon from '#lib/ui/Icon.svelte';
  import BottomSheet from '#lib/ui/BottomSheet.svelte';
  import { slidingIndicator } from '#lib/ui/tabs.ts';
  import RangeFilter from './RangeFilter.svelte';
  import { scrollCatalog } from './scroll';
  import { catalogViewport } from './viewport';
  import FilterOptions from './FilterOptions.svelte';
  import {
    parseCatalog,
    PAGE_SIZE,
    profileGamePickerLink,
    profileGamePickerReturn,
    gameFilterLink,
  } from './query';
  import PreviewCard from './PreviewCard.svelte';
  import { fetchBlurhashes, type Hash } from './blurhash-client';
  import type { PublicConfig } from '#lib/config.ts';
  import { fallbackImage } from '#lib/config.ts';
  import type { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  const { t, current: language, formatNumber, plural } = useLanguage();
  type Data = Awaited<ReturnType<typeof fetchCatalog>> &
    Awaited<ReturnType<typeof fetchCatalogFilters>>;
  let {
    data,
    picker,
  }: {
    picker?: {
      url: URL;
      loading: boolean;
      change: (url: URL) => Promise<void>;
      has: (id: number) => boolean;
      action: Snippet<[CatalogCard]>;
    };
    data: Data & { config: PublicConfig; session: Session; catalogMode: 'grid' | 'table' };
  } = $props();
  let hideAdded = $state(false);
  let term = $state(untrack(() => data.query.name ?? ''));
  let debounce: ReturnType<typeof setTimeout>;
  function search(name: string) {
    term = name;
    clearTimeout(debounce);
    debounce = setTimeout(() => navigate({ name }), 250);
  }
  function clearPicker(clearSearch = false) {
    if (!picker) return;
    hideAdded = false;
    if (clearSearch) {
      term = '';
      clearTimeout(debounce);
    }
    void picker.change(new URL(resetLink(clearSearch), picker.url));
  }
  let activeFilters = $derived(
    data.query.tags.length +
      data.query.excludedTags.length +
      data.query.dependencies.length +
      data.query.excludedDependencies.length +
      data.query.excludedConflicts.length +
      data.query.genres.length +
      Number(Boolean(data.query.relation)) +
      Number(hideAdded) +
      Number(data.query.independent) +
      Number(data.query.adult !== 0) +
      Number(data.query.gameType !== 'all') +
      Number(data.query.directMin !== undefined || data.query.directMax !== undefined) +
      Number(data.query.torrentMin !== undefined || data.query.torrentMax !== undefined) +
      Number(data.query.unpackedMin !== undefined || data.query.unpackedMax !== undefined),
  );
  let mode = $state<'grid' | 'table'>(untrack(() => data.catalogMode));
  let selected = $state<CatalogCard | null>(null);
  let filterOpen = $state(false);
  let profileCatalog = $derived(
    page.url.pathname.startsWith('/user/') && Boolean(data.query.author),
  );
  let selectingGame = $derived(profileCatalog && data.query.kind === 'game');
  let filterButton: HTMLButtonElement;
  let isNavigating = $derived(
    picker
      ? picker.loading
      : Boolean(navigating.to && navigating.to.url.pathname === page.url.pathname),
  );
  function closeFilters() {
    filterOpen = false;
    filterButton?.focus({ preventScroll: true });
  }
  const { parked, observe, masonry, focusCard } = catalogViewport();
  let extra = $state.raw<CatalogCard[]>([]);
  let hashes = $state<Record<string, Hash>>({});
  const requested = new Set<string>();
  let extraPagination = $state<Data['pagination'] | null>(null);
  let loadingMore = $state(false);
  let showPlaceholders = $state(false);
  let dependencyOptions = $state<Record<number, { name: string; logo?: string; adult?: boolean }>>(
    {},
  );
  $effect(() => {
    for (const entry of data.dependencyOptions) dependencyOptions[entry.id] = entry;
  });
  let loadError = $state('');
  let generation = 0;
  let stopRestore: (() => void) | undefined;
  onDestroy(() => stopRestore?.());
  function resetLoading() {
    stopRestore?.();
    generation++;
    hashes = {};
    requested.clear();
    loadingMore = false;
    showPlaceholders = false;
    loadError = '';
  }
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
    resetLoading();
    extra = [];
    extraPagination = null;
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
    const current = generation;
    await tick();
    if (generation !== current) return;
    const node = catalogMain?.querySelector<HTMLElement>('[data-card-id="' + anchor.id + '"]');
    if (!node) return;
    const controller = new AbortController();
    const adjust = () => {
      if (!controller.signal.aborted && node.isConnected)
        window.scrollBy(0, node.getBoundingClientRect().top - anchor.top);
    };
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(adjust);
    });
    const observer = new ResizeObserver(adjust);
    observer.observe(catalogMain);
    // A later image resize must not undo the user's first scroll or key press.
    stopRestore = () => {
      controller.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      clearTimeout(timer);
      stopRestore = undefined;
    };
    const timer = setTimeout(stopRestore, 800);
    for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown'])
      window.addEventListener(event, stopRestore, {
        capture: true,
        passive: true,
        signal: controller.signal,
      });
  }
  if (untrack(() => !picker))
    snapshot({
      capture: () => ({
        extra,
        parked: [...parked],
        pagination: $state.snapshot(extraPagination),
        selected: selected?.id ?? null,
        anchor: captureAnchor(),
        mode,
      }),
      restore: (saved) => {
        filterOpen = false;
        resetLoading();
        previousItems = data.items;
        previousQuery = JSON.stringify(data.query);
        extra = saved.extra;
        extraPagination = saved.pagination;
        mode = saved.mode;
        parked.clear();
        for (const [id, height] of saved.parked ?? []) parked.set(id, height);
        selected = [...data.items, ...extra].find((card) => card.id === saved.selected) ?? null;
        void restoreAnchor(saved.anchor);
      },
    });
  let pagination = $derived(extraPagination ?? data.pagination);
  let allItems = $derived([...data.items, ...extra]);
  let list = $derived(hideAdded && picker ? allItems.filter((m) => !picker?.has(m.id)) : allItems);
  let placeholders = $derived(
    showPlaceholders
      ? Math.min(
          PAGE_SIZE,
          Math.max(0, pagination.total - (pagination.page + 1) * pagination.page_size),
        )
      : 0,
  );
  $effect(() => {
    if (page.data.readOnlyCrawler) return;
    const paths = list.map((card) => card.logo).filter((path) => !requested.has(path));
    if (!paths.length) return;
    for (const path of paths) requested.add(path);
    const current = generation;
    void fetchBlurhashes(data.config, paths).then((items) => {
      if (current !== generation) return;
      for (const item of items) hashes[item.path] = item;
    });
  });
  let sortOptions = $derived(
    data.query.kind === 'game'
      ? [
          ['mods_downloads', t('Популярные')],
          ['mods_count', t('Число модов')],
          ['name', t('По названию')],
          ['created_at', t('Новые')],
        ]
      : [
          ['downloads', t('Популярные')],
          ['rating', t('По рейтингу')],
          ['name', t('По названию')],
          ['created_at', t('Новые')],
          ['updated_at', t('Обновлённые')],
          ...(data.query.kind === 'mod'
            ? [
                ['file_date', t('Новые файлы')],
                ['size_direct', t('Размер архива')],
                ['size_torrent', t('Размер торрента')],
                ['size_unpacked', t('Вес мода')],
                ['dependents_count', t('Число плагинов')],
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
  let pendingUrl: URL | null = null;
  let requestedAdult = $state<string | null>(null);
  function changeAdult(input: HTMLSelectElement) {
    const value = input.value;
    if (value !== '0' && !canShowAdult(page.data.indexPublic && !data.query.showNotPublic, 0)) {
      input.value = String(data.query.adult);
      requestedAdult = value;
      return;
    }
    navigate({ adult: value });
  }
  function cancelAdult() {
    requestedAdult = null;
    if (data.pendingAdult !== null) {
      if (picker) return navigate({ adult: null });
      const url = new URL(page.url.href);
      url.searchParams.delete('adult');
      url.searchParams.delete('page');
      void goto(url, { replaceState: true, reset: false });
    }
  }
  function allowAdult() {
    if (data.pendingAdult !== null) return picker ? picker.change(picker.url) : invalidateAll();
    const adult = requestedAdult;
    requestedAdult = null;
    if (adult !== null) navigate({ adult });
  }
  function activeUrl() {
    return new URL(
      pendingUrl?.href ??
        picker?.url.href ??
        (navigating.to?.url.pathname === page.url.pathname
          ? navigating.to.url.href
          : page.url.href),
    );
  }
  function navigate(values: Record<string, string | number | null | undefined>, reset = true) {
    const url = activeUrl();
    if (reset) url.searchParams.delete('page');
    for (const [key, value] of Object.entries(values)) {
      if (value === null || value === undefined || value === '') url.searchParams.delete(key);
      else url.searchParams.set(key, String(value));
    }
    selected = null;
    if (page.data.readOnlyCrawler) {
      location.assign(url.href);
      return;
    }
    pendingUrl = url;
    void (picker ? picker.change(url) : goto(url, { reset: false }))
      .catch(() => {
        if (pendingUrl === url) loadError = t('Не удалось применить фильтры. Попробуйте ещё раз.');
      })
      .finally(() => {
        if (pendingUrl === url) pendingUrl = null;
      });
  }
  function kindLink(kind: CatalogKind) {
    if (profileCatalog && kind === 'game')
      return selectingGame ? page.url.pathname + page.url.search : profileGamePickerLink(page.url);
    if (selectingGame && kind !== 'game') {
      const returnUrl = new URL(profileGamePickerReturn(page.url), page.url.href);
      return (
        '/user/' +
        data.query.author +
        '/' +
        (kind === 'mod' ? 'mods' : 'modpacks') +
        returnUrl.search
      );
    }
    const params = new URLSearchParams({ kind });
    if (data.query.name) params.set('name', data.query.name);
    if (kind !== 'game' && data.query.game) params.set('game', String(data.query.game));
    if (data.query.author && kind !== 'game') params.set('author_id', String(data.query.author));
    if (data.query.author && page.url.pathname.startsWith('/user/') && kind !== 'game') {
      if (data.query.showNotPublic) params.set('show_not_public', 'true');
      params.delete('author_id');
      return (
        '/user/' + data.query.author + '/' + (kind === 'mod' ? 'mods' : 'modpacks') + '?' + params
      );
    }
    return '/?' + params;
  }
  function resetLink(clearSearch = false) {
    const url = picker ? activeUrl() : new URL(page.url.href);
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
          'select_game',
          'return_query',
          'show_not_public',
        ].includes(key)
      )
        url.searchParams.delete(key);
    }
    if (clearSearch) url.searchParams.delete('name');
    return url.pathname + url.search;
  }
  function pageLink(index: number) {
    const url = new URL(picker?.url.href ?? page.url.href);
    url.searchParams.set('page', String(index));
    return url.pathname + url.search;
  }
  async function loadMore() {
    if (data.pendingAdult !== null || loadingMore || isNavigating || !pagination.has_next) return;
    loadingMore = true;
    loadError = '';
    const current = generation;
    const url = new URL('/api/catalog', page.url.href);
    url.search = picker?.url.search ?? page.url.search;
    url.searchParams.set('kind', data.query.kind);
    if (data.query.author) url.searchParams.set('author_id', String(data.query.author));
    url.searchParams.set('page', String(pagination.page + 1));
    // Fast responses do not need an entire page of animated temporary cards.
    const pending = setTimeout(() => {
      if (current === generation) showPlaceholders = true;
    }, 150);
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(data.config.requestTimeoutMs),
      });
      if (!response.ok) throw new Error(t('Не удалось загрузить каталог'));
      const result = (await response.json()) as {
        items: CatalogCard[];
        pagination: Data['pagination'];
      };
      if (current !== generation) return;
      const ids = new Set(allItems.map((card) => card.id));
      extra = [...extra, ...result.items.filter((card) => !ids.has(card.id))];
      extraPagination = result.pagination;
    } catch (cause) {
      if (current === generation)
        loadError = cause instanceof Error ? cause.message : t('Ошибка загрузки');
    } finally {
      clearTimeout(pending);
      if (current === generation) {
        loadingMore = false;
        showPlaceholders = false;
      }
    }
  }
  function autoLoad(node: HTMLElement, currentPage: number) {
    if (page.data.readOnlyCrawler) return;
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
    const current = parseCatalog(activeUrl().searchParams, data.query.author, data.query.kind);
    const lists = {
      tags: current.tags,
      excluded_tags: current.excludedTags,
      dependencies: current.dependencies,
      excluded_dependencies: current.excludedDependencies,
      excluded_conflicts: current.excludedConflicts,
      genres: current.genres,
    };
    values = lists[key as keyof typeof lists] ?? values;
    const adding = !values.includes(id);
    const changes: Record<string, string> = {
      [key]: (adding ? [...values, id] : values.filter((v) => v !== id)).join(','),
    };
    if (adding && key === 'tags')
      changes.excluded_tags = current.excludedTags.filter((v) => v !== id).join(',');
    if (adding && key === 'excluded_tags')
      changes.tags = current.tags.filter((v) => v !== id).join(',');
    if (adding && key === 'dependencies')
      changes.excluded_dependencies = current.excludedDependencies
        .filter((v) => v !== id)
        .join(',');
    if (adding && key === 'excluded_dependencies')
      changes.dependencies = current.dependencies.filter((v) => v !== id).join(',');
    navigate(changes);
  }
  function selectDependency(
    key: string,
    entry: { id: number; name: string; logo?: string; adult?: boolean },
    values: number[],
  ) {
    dependencyOptions[entry.id] = entry;
    toggleList(key, entry.id, values);
  }
  function setMode(value: 'grid' | 'table') {
    mode = value;
    selected = null;
    if (picker) return;
    localStorage.setItem('ow-catalog-mode', value);
    document.cookie = 'ow_catalog_mode=' + value + '; Path=/; Max-Age=31536000; SameSite=Lax';
  }
  onMount(() => {
    if (picker) {
      const responsive = () => {
        if (mq.matches) setMode('table');
        else filterOpen = false;
      };
      const mq = window.matchMedia('(max-width: 912px)');
      mq.addEventListener('change', responsive);
      return () => {
        clearTimeout(debounce);
        mq.removeEventListener('change', responsive);
      };
    }
    if (!document.cookie.split('; ').some((item) => item.startsWith('ow_catalog_mode='))) {
      const saved = localStorage.getItem('ow-catalog-mode');
      if (saved === 'table' || saved === 'grid') setMode(saved);
    }
    const mq = window.matchMedia('(max-width: 912px)');
    const update = () => {
      if (!mq.matches) filterOpen = false;
    };
    update();
    mq.addEventListener('change', update);
    const stopScroll = scrollCatalog(catalogHeader, filterPanel, filterRail, catalogMain);
    return () => {
      mq.removeEventListener('change', update);
      stopScroll();
    };
  });
  // Keep each card in its original column while natural image dimensions arrive.
  // Each column packs independently, so loading a cover cannot reorder the catalog.
  let masonryColumns = $state(0);
  function measureColumns(node: HTMLElement) {
    let width = 0;
    const measure = () => {
      if (!node.clientWidth || width === node.clientWidth) return;
      width = node.clientWidth;
      // Ignore implicit tracks left by items assigned to columns before the grid narrowed.
      masonryColumns = getComputedStyle(node)
        .gridTemplateColumns.split(' ')
        .filter((track) => parseFloat(track) > 0).length;
    };
    measure();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(node);
    return {
      destroy: () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
      },
    };
  }
</script>

{#snippet filterHeading()}
  <div class="filter-head">
    <strong>
      {t('Фильтры')}{#if activeFilters}
        <span class="filter-count">{activeFilters}</span>{/if}
    </strong>{#if picker}<button class="quiet" onclick={() => clearPicker()}>
        {t('Сбросить')}
      </button>{:else}<a class="action quiet" href={resetLink()}>{t('Сбросить')}</a>{/if}
  </div>
{/snippet}
{#snippet filters(inSheet = false)}
  {#if !picker || inSheet}{@render filterHeading()}{/if}
  {#if data.query.kind === 'game'}
    <label class="form-field">
      <span>{t('Тип')}</span><select
        value={data.query.gameType}
        onchange={(e) => navigate({ game_type: e.currentTarget.value })}
      >
        <option value="all">{t('Все')}</option><option value="game">{t('Игры')}</option><option
          value="app"
        >
          {t('Приложения')}
        </option>
      </select>
    </label>
    <h3>{t('Жанры')}</h3>
    {#each data.genres as genre (genre.id)}<label class="check">
        <input
          type="checkbox"
          checked={data.query.genres.includes(genre.id)}
          onchange={() => toggleList('genres', genre.id, data.query.genres)}
        />{localizedName(genre, language())}
      </label>{/each}
  {:else}
    <select
      aria-label={t('Контент 18+')}
      value={data.query.adult}
      onchange={(e) => changeAdult(e.currentTarget)}
    >
      <option value={0}>{t('Без 18+')}</option><option value={-1}>{t('Без и с 18+')}</option><option
        value={1}
      >
        {t('Только 18+')}
      </option>
    </select>
    {#if picker}
      <label class="check">
        <input type="checkbox" bind:checked={hideAdded} />{t('Скрыть добавленные')}
      </label>
    {/if}
    {#if data.query.author}<label class="check">
        <input
          type="checkbox"
          checked={data.query.showNotPublic}
          onchange={(e) => navigate({ show_not_public: String(e.currentTarget.checked) })}
        />{t('Включить закрытые')}
      </label>{/if}
    {#if data.query.kind === 'mod'}
      <div class="filter-head border-top"><strong>{t('Зависимости и конфликты')}</strong></div>
      {#if data.query.relation}
        {@const label = relationLabel(data.query.relation, t)}
        <div class="chosen-filter">
          <div class="chosen-content">{label}</div>
          <button
            type="button"
            aria-label={t('Снять фильтр: ') + label}
            onclick={() => navigate({ relation_build_id: null, relation_kind: null })}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      {/if}
      <label class="check">
        <input
          type="checkbox"
          checked={independent}
          onchange={(e) =>
            navigate({ independents: e.currentTarget.checked ? 'yes' : null, depen: null })}
        />{t('Независимые моды')}
      </label>
      <FilterOptions
        config={data.config}
        kind="mod"
        gameId={data.query.game}
        actions={[
          {
            label: t('Требовать зависимость'),
            icon: 'plus',
            active: (id) => data.query.dependencies.includes(id),
            disabled: independent,
            run: (entry) => selectDependency('dependencies', entry, data.query.dependencies),
          },
          {
            label: t('Исключить зависимость'),
            icon: 'minus',
            active: (id) => data.query.excludedDependencies.includes(id),
            disabled: independent,
            danger: true,
            run: (entry) =>
              selectDependency('excluded_dependencies', entry, data.query.excludedDependencies),
          },
          {
            label: t('Исключить конфликтующие моды'),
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
          {#each [{ key: 'dependencies', label: t('Зависимость'), icon: 'plus', ids: data.query.dependencies }, { key: 'excluded_dependencies', label: t('Без зависимости'), icon: 'minus', ids: data.query.excludedDependencies }, { key: 'excluded_conflicts', label: t('Без конфликта'), icon: 'conflict', ids: data.query.excludedConflicts }] as filter (filter.key)}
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
                  <span>
                    <AdultBadge adult={dependencyOptions[id]?.adult} />{dependencyOptions[id]
                      ?.name ?? '#' + id}
                  </span>
                  <small><Icon name={filter.icon} size={12} />{filter.label}</small>
                </div>
                <button
                  type="button"
                  title={t('Снять фильтр: ') + (dependencyOptions[id]?.name ?? '#' + id)}
                  aria-label={t(
                    'Снять фильтр «{0}»: {1}',
                    filter.label,
                    dependencyOptions[id]?.name ?? '#' + id,
                  )}
                  disabled={independent && filter.key !== 'excluded_conflicts'}
                  onclick={() => toggleList(filter.key, id, filter.ids)}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            {/each}
          {/each}
        </div>
      {/if}
    {/if}
    <div class="filter-head"><strong>{t('Теги')}</strong></div>
    {#if data.game}
      <FilterOptions
        config={data.config}
        kind="tag"
        gameId={data.query.game}
        initial={data.tags}
        actions={[
          {
            label: t('Включить'),
            icon: 'plus',
            active: (id) => data.query.tags.includes(id),
            run: (entry) => toggleList('tags', entry.id, data.query.tags),
          },
          {
            label: t('Исключить'),
            icon: 'minus',
            active: (id) => data.query.excludedTags.includes(id),
            danger: true,
            run: (entry) => toggleList('excluded_tags', entry.id, data.query.excludedTags),
          },
        ]}
      />
    {:else}<p class="muted">{t('Выберите игру, чтобы увидеть её теги.')}</p>{/if}
    {#if data.query.kind === 'mod'}<details
        class="size-filters"
        open={data.query.directMin !== undefined ||
          data.query.directMax !== undefined ||
          data.query.torrentMin !== undefined ||
          data.query.torrentMax !== undefined ||
          data.query.unpackedMin !== undefined ||
          data.query.unpackedMax !== undefined}
      >
        <summary><Icon name="summary" size={14} />{t('Размер файлов')}</summary>
        <div class="size-filter-content">
          {#each [{ key: 'size_direct', label: t('Вес архива'), min: data.query.directMin, max: data.query.directMax, range: data.feed?.size_direct }, { key: 'size_torrent', label: t('Через торрент'), min: data.query.torrentMin, max: data.query.torrentMax, range: data.feed?.size_torrent }, { key: 'size_unpacked', label: t('Вес мода'), min: data.query.unpackedMin, max: data.query.unpackedMax, range: data.feed?.size_unpacked }] as range}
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
        </div>
      </details>{/if}
  {/if}
{/snippet}
{#snippet item(card: CatalogCard)}
  <PreviewCard
    {card}
    {mode}
    bind:selected
    parked={parked.has(card.id)}
    hash={hashes[card.logo]}
    gameSelectionHref={selectingGame ? gameFilterLink(page.url, card.id) : undefined}
  />
  {#if picker}<div class="pick-action" class:over={mode === 'grid'}>
      {@render picker.action(card)}
    </div>{/if}
{/snippet}
<section class="catalog-header" class:embedded={!!picker} bind:this={catalogHeader}>
  {#if picker}
    <div class="picker-filter-title">{@render filterHeading()}</div>
    <div class="pack-search">
      <Icon name="search" /><input
        type="search"
        aria-label={t('Найти мод')}
        placeholder={t('Найти мод')}
        value={term}
        oninput={(e) => search(e.currentTarget.value)}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            clearTimeout(debounce);
            navigate({ name: term });
          }
        }}
      />
    </div>
  {:else}
    {#if selectingGame}<a class="selected-game" href={gameFilterLink(page.url)}>
        <span class="game-placeholder"><Icon name="grid" /></span><span>
          {t('Все игры')}<small>{t('Снять фильтр по игре')}</small>
        </span>
      </a>
    {:else}<a
        class="selected-game"
        href={profileCatalog ? profileGamePickerLink(page.url) : '/?kind=game'}
      >
        {#if data.game}<img src={data.game.logo} alt="" /><span>
            {data.game.name}<small>{t('Выбрать игру')}</small>
          </span>{:else}<span class="game-placeholder"><Icon name="grid" /></span><span>
            {t('Все игры')}<small>{t('Выбрать игру')}</small>
          </span>{/if}
        <span class="game-picker-arrow"><Icon name="chevron" size={17} /></span>
      </a>{/if}
    <nav class="tabs sliding-tabs" aria-label={t('Каталог')} use:slidingIndicator={data.query.kind}>
      <a href={kindLink('mod')} class:active={data.query.kind === 'mod'}>{t('Моды')}</a>
      <a href={kindLink('modpack')} class:active={data.query.kind === 'modpack'}>{t('Модпаки')}</a>
      <a href={kindLink('game')} class:active={data.query.kind === 'game'}>
        {profileCatalog ? t('Выбор игры') : t('Игры')}
      </a>
    </nav>
  {/if}
  <div class="catalog-controls">
    <button class="filter-button" bind:this={filterButton} onclick={() => (filterOpen = true)}>
      <Icon name="filter" />{t('Фильтры')}{#if activeFilters}<span class="filter-count">
          {activeFilters}
        </span>{/if}
    </button>
    <div class="sort" role="group" aria-label={t('Сортировка')}>
      <select
        aria-label={t('Сортировка')}
        value={data.query.sort.replace(/^-/, '')}
        onchange={(e) =>
          navigate({ sort: (e.currentTarget.value === 'name' ? '' : '-') + e.currentTarget.value })}
      >
        {#each sortOptions as [value, label]}<option {value}>{label}</option>{/each}
      </select><button
        title={currentSort.startsWith('-')
          ? t('По убыванию — изменить на возрастание')
          : t('По возрастанию — изменить на убывание')}
        aria-label={currentSort.startsWith('-')
          ? t('По убыванию — изменить на возрастание')
          : t('По возрастанию — изменить на убывание')}
        onclick={() =>
          navigate({
            sort: currentSort.startsWith('-') ? currentSort.slice(1) : '-' + currentSort,
          })}
      >
        <Icon name="sort-desc" active={!currentSort.startsWith('-')} />
      </button>
    </div>
    <div class="view-switch">
      <button
        title={t('Карточки')}
        aria-label={t('Карточки')}
        aria-pressed={mode === 'grid'}
        class:active={mode === 'grid'}
        onclick={() => setMode('grid')}
      >
        <Icon name="grid" />
      </button><button
        title={t('Таблица')}
        aria-label={t('Таблица')}
        aria-pressed={mode === 'table'}
        class:active={mode === 'table'}
        onclick={() => setMode('table')}
      >
        <Icon name="table" />
      </button>
    </div>
  </div>
</section>
<div class="catalog-body" class:embedded={!!picker}>
  <aside class="filters" bind:this={filterRail}>
    <div class="filter-panel" bind:this={filterPanel}>{@render filters()}</div>
  </aside>
  <svelte:element
    this={picker ? 'div' : 'main'}
    bind:this={catalogMain}
    onfocusin={focusCard}
    class="catalog-main"
    aria-busy={isNavigating}
    class:loading={isNavigating}
  >
    {#if !picker && data.query.name && (list.length || pagination.has_next)}<div class="list-meta">
        <span>
          {formatNumber(pagination.total)}
          {plural(pagination.total, t('результат'), t('результата'), t('результатов'))}
        </span><span>
          {t('Поиск:')}
          {data.query.name}
        </span>
      </div>{/if}
    {#if !list.length && !pagination.has_next}
      {#if picker}<div class="no-results">
          <h2>{t('Ничего не найдено')}</h2>
          <button onclick={() => clearPicker(true)}>{t('Сбросить')}</button>
        </div>{:else}<EmptyCatalog {data} {navigate} resetHref={resetLink(true)} />{/if}
    {:else if mode === 'grid'}
      <div class="masonry" use:measureColumns>
        {#each list as card, index (card.id)}
          <article
            data-card-id={card.id}
            style:grid-column={masonryColumns ? (index % masonryColumns) + 1 : undefined}
            class="card"
            style:height={parked.get(card.id)}
            use:observe
            use:masonry
            class:selected={selected?.id === card.id}
          >
            {@render item(card)}
          </article>
        {/each}
        {#each Array.from({ length: placeholders }) as _, index (index)}<article
            class="card skeleton-card"
            style:grid-column={masonryColumns
              ? ((list.length + index) % masonryColumns) + 1
              : undefined}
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
          {data.query.kind === 'game'
            ? t('Игра')
            : data.query.kind === 'modpack'
              ? t('Модпак')
              : t('Мод')}
        </span>
        <div>
          <span>{t('Скачивания')}</span><span>
            {data.query.kind === 'game'
              ? t('Моды')
              : data.query.kind === 'modpack'
                ? t('Рейтинг')
                : t('Размер')}
          </span>
        </div>
      </div>
      <div class="catalog-table">
        {#each list as card (card.id)}
          <article
            data-card-id={card.id}
            style:height={parked.get(card.id)}
            use:observe
            class:selected={selected?.id === card.id}
          >
            {@render item(card)}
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
    {#if pagination.has_next}<div class="pagination" use:autoLoad={pagination.page}>
        <a
          class="action load-more"
          href={pageLink(pagination.page + 1)}
          onclick={(e) => {
            if (page.data.readOnlyCrawler) return;
            e.preventDefault();
            void loadMore();
          }}
        >
          {loadingMore ? t('Загрузка…') : t('Загрузить ещё')}
        </a>{#if loadError}<span class="error-text">{loadError}</span>{/if}
      </div>{/if}
    {#if data.pagination.has_previous && list.length}<div class="pagination">
        <a class="action" href={pageLink(data.pagination.page - 1)}>
          <Icon name="prev" size={16} />{t('Предыдущая страница')}
        </a>
      </div>{/if}
  </svelte:element>
</div>
{#if filterOpen}
  <BottomSheet
    label={t('Фильтры')}
    closeLabel={t('Закрыть фильтры')}
    initiallyExpanded
    onClose={closeFilters}
  >
    {@render filters(true)}
    {#snippet footer(dismiss)}
      <button class="primary filter-results" onclick={dismiss}>{t('Показать результаты')}</button>
    {/snippet}
  </BottomSheet>
{/if}

{#if requestedAdult !== null || data.pendingAdult !== null}
  <AgeConfirmation
    context="filter"
    modpack={data.query.kind === 'modpack'}
    onCancel={cancelAdult}
    onConfirm={allowAdult}
  />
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
  .catalog-header,
  .catalog-body {
    --filter-width: 238px;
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
    padding-right: 12px;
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
  .filter-head strong {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .filters .filter-head strong,
  .picker-filter-title .filter-head strong {
    font-size: 14px;
  }
  .filters .check {
    color: var(--secondary);
  }
  .selected-game {
    width: var(--filter-width);
    padding-left: 12px;
    border-radius: 0;
    outline-offset: -2px;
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
  .game-picker-arrow {
    display: flex;
    flex: none;
    color: var(--secondary);
    padding-right: 4px;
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
  .sort select {
    min-width: 145px;
  }
  .sort,
  .view-switch {
    gap: 0;
  }
  .sort button,
  .view-switch button {
    border-radius: 0;
  }
  .sort select,
  .view-switch button:first-child {
    border-radius: 4px 0 0 4px;
  }
  .sort button,
  .view-switch button:last-child {
    border-radius: 0 4px 4px 0;
  }
  .sort button {
    border-left: 0;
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
    grid-template-columns: var(--filter-width) minmax(0, 1fr);
    gap: 14px;
    padding: 0 13px 15px 0;
  }
  .filters {
    position: relative;
    min-width: 0;
    overflow-anchor: none;
    background: var(--surface);
    border-right: 1px solid var(--border);
  }
  /* The rail grows with every page. Only its last 56px need a gradient. */
  .filters::before {
    content: '';
    position: absolute;
    inset: auto -1px 0 0;
    height: min(56px, 100%);
    background: linear-gradient(transparent, var(--background));
    pointer-events: none;
  }
  .filter-panel {
    position: sticky;
    top: var(--filter-top, 54px);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .filter-count {
    display: inline-grid;
    place-items: center;
    min-width: 20px;
    height: 20px;
    padding: 0 4px;
    border-radius: 4px;
    background: var(--control);
    color: var(--text);
    font-size: 12px;
  }
  .size-filters {
    border-top: 1px solid var(--border);
    padding-top: 10px;
  }
  .size-filters summary {
    cursor: pointer;
    font-weight: 700;
  }
  .size-filter-content {
    display: grid;
    gap: 12px;
    margin-top: 8px;
  }
  .filter-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 16px;
  }
  .filter-head :is(a, button) {
    font-size: 12px;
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
  .catalog-body :global(:focus-visible) {
    scroll-margin-bottom: var(--catalog-footer-space, 0px);
  }
  .catalog-main.loading {
    opacity: 0.6;
  }
  .catalog-main {
    transition: opacity 160ms ease;
  }
  .catalog-main {
    align-self: start;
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
    grid-auto-columns: 0;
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
  /* Hold the previous track count while a restored cover is decoding. */
  .card:has(:global(.media.waiting)) {
    height: var(--restoring-height, auto);
  }
  /* Do not replay the entrance animation when scrolling back to a cover. */
  article:global([data-restored]) :global(.media :is(img, .cover)) {
    transition: none;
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
  .card-body {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 5px 8px 7px;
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
    background: var(--background);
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

  .pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin: 20px 0;
    color: var(--muted);
  }
  .filter-results {
    width: 100%;
  }

  @media (max-width: 912px) {
    .catalog-header {
      height: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0;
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
      padding-left: 12px;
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
      margin: 5px 5px 5px 12px;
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
    .table-row {
      gap: 9px;
      padding: 7px 4px;
    }
    .table-heading div {
      display: none;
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
  .table-heading div {
    padding-right: 34px;
  }
  @media (max-width: 375px) {
    .selected-game img {
      max-width: 32px;
    }
    .selected-game {
      gap: 6px;
    }
    .selected-game span {
      font-size: 13px;
    }
    .selected-game small {
      font-size: 10px;
    }
    .view-switch button {
      padding: 5px 7px;
    }
  }
  .catalog-main {
    padding-top: 12px;
  }
  .load-more:not(:hover) {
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
    .row-title {
      max-width: none;
    }
  }

  .filter-head button.quiet {
    color: var(--link);
    padding: 3px;
    background: transparent;
    border: 0;
  }
  .embedded.catalog-header {
    top: 0;
    align-items: center;
    z-index: 16;
    gap: 12px;
  }
  .embedded {
    --filter-width: clamp(195px, 15vw, 238px);
  }
  .embedded .filter-panel {
    top: 60px;
    max-height: calc(100cqh - 60px);
    padding-bottom: var(--feed-fade);
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .picker-filter-title {
    flex: 0 0 var(--filter-width);
    padding-inline: 16px;
  }
  .pack-search {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1;
    min-width: 0;
    color: var(--muted);
  }
  .pack-search :global(svg) {
    position: absolute;
    left: 11px;
    pointer-events: none;
  }
  .pack-search input {
    height: 36px;
    width: 100%;
    padding-left: 36px;
  }
  .pick-action.over {
    position: absolute;
    right: 8px;
    top: 8px;
    z-index: 1;
  }
  .embedded .card :global(.media) {
    min-height: 56px;
  }
  .embedded .masonry {
    grid-template-columns: repeat(auto-fill, minmax(min(195px, 48%), 1fr));
  }
  .embedded .catalog-table article {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px;
    padding-right: 6px;
  }
  .embedded .table-heading div {
    display: none;
  }
  @media (min-width: 913px) {
    @container (max-width:600px) {
      .embedded.catalog-body .masonry {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
  @media (min-width: 913px) and (max-width: 1180px) {
    .embedded .masonry {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .embedded .sort select {
      width: 112px !important;
    }
    .embedded .picker-filter-title,
    .embedded .filter-panel {
      padding-inline: 10px;
    }
    .embedded {
      --filter-width: 175px;
    }
  }
  .no-results {
    text-align: center;
    margin: 48px auto;
  }
  @container (max-width:915px) {
    .embedded :global(.row-side) {
      display: none;
    }
    .embedded :global(.row-image) {
      width: 60px;
      height: 40px;
    }
  }
  @media (max-width: 1270px) {
    .embedded .sort select {
      min-width: 0;
      width: 124px;
    }
    .embedded .catalog-controls button {
      padding-inline: 7px;
    }
    .embedded.catalog-header {
      gap: 7px;
    }
  }
  @media (max-width: 912px) {
    .embedded.catalog-header {
      display: grid;
      height: auto;
      grid-template-columns: 1fr auto;
      gap: 5px;
      padding: 8px 12px;
    }
    .embedded .picker-filter-title {
      display: none;
    }
    .embedded .pack-search {
      grid-column: 1 / -1;
    }
    .embedded .filter-button {
      grid-row: 2;
      grid-column: 2;
      margin: 0;
    }
    .embedded .sort {
      grid-row: 2;
      grid-column: 1;
      margin: 0;
      max-width: 200px;
    }
    .embedded .view-switch {
      display: none;
    }
    .embedded .table-heading,
    .embedded :global(.short),
    .embedded :global(.mobile-metrics) {
      display: none;
    }
    .embedded .catalog-table :global(.row-image) {
      width: 38px;
      min-width: 38px;
      height: 38px;
    }
    .embedded .catalog-table :global(.row-image img) {
      height: 100%;
      width: 100%;
      object-fit: cover;
    }
    .embedded .catalog-table :global(.row-toggle) {
      font-size: 13px;
    }
    .embedded .catalog-table :global(.row-arrow) {
      padding: 0 4px;
    }
    .embedded .catalog-table :global(.row-content) {
      padding: 8px 4px;
      gap: 9px;
    }
  }
</style>
