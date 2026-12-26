<script lang="ts">
  import type { Session } from '#lib/api/types.ts';
  import { page } from '$app/state';
  import Icon from '#lib/ui/Icon.svelte';
  import CatalogScene from '#lib/ui/status/CatalogScene.svelte';
  import StatusMessage from '#lib/ui/status/StatusMessage.svelte';
  import { filterChips } from './empty.ts';
  import type { fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  import { gameFilterLink, type CatalogQuery } from './query.ts';
  let {
    data,
    navigate,
    resetHref,
  }: {
    data: Awaited<ReturnType<typeof fetchCatalogFilters>> & {
      query: CatalogQuery;
      session: Session;
    };
    navigate: (values: Record<string, string | null>) => void;
    resetHref: string;
  } = $props();

  let q = $derived(data.query);
  let game = $derived(data.game);
  let chips = $derived(filterChips(q, data.tags, data.genres, data.dependencyOptions));
  let tagCount = $derived(q.tags.length + q.excludedTags.length);
  let onlyTags = $derived(
    tagCount > 0 && q.kind !== 'game' && chips.length === tagCount + Number(Boolean(q.name)),
  );
  let pastEnd = $derived(q.page > 0);
  let searching = $derived(chips.length > 0 || pastEnd);
  let pack = $derived(q.kind === 'modpack');
  let session = $derived(data.session);
  let canCreate = $derived(
    !q.author &&
      (pack ? session.canAddModpack : q.kind === 'mod' ? session.canAddMod : session.canAddGame),
  );
  let createLabel = $derived(
    pack ? 'Создать модпак' : q.kind === 'mod' ? 'Загрузить мод' : 'Создать игру',
  );
  let catalogHref = $derived('/?kind=' + q.kind + (game ? '&game=' + game.id : ''));
  let title = $derived(
    pastEnd
      ? 'На этой странице нет результатов'
      : searching
        ? 'Ничего не найдено'
        : pack
          ? 'Модпаков пока нет'
          : q.kind === 'game'
            ? 'Игр пока нет'
            : 'Модов пока нет',
  );
  let description = $derived.by(() => {
    if (pastEnd) return 'Перейдите на первую страницу с текущими фильтрами.';
    if (onlyTags)
      return q.name
        ? 'Снимите один из тегов или измените запрос.'
        : 'Попробуйте снять один из тегов.';
    if (searching)
      return q.name
        ? chips.length === 1
          ? 'Измените запрос или очистите поиск.'
          : 'Снимите фильтр или измените запрос.'
        : 'Попробуйте снять один из фильтров.';
    if (q.author) return 'У автора пока нет доступных публикаций в этом разделе.';
    if (pack && canCreate)
      return 'Соберите первый модпак' + (game ? ' для ' + game.name : '') + ' из любимых модов.';
    if (pack) return 'Пока можно выбрать отдельные моды' + (game ? ' для ' + game.name : '') + '.';
    if (canCreate)
      return game
        ? 'Загрузите первый мод для ' + game.name + '.'
        : 'Добавьте первую публикацию в этот раздел.';
    return game ? 'Попробуйте выбрать другую игру.' : 'Загляните сюда позже.';
  });
</script>

<section class="empty-catalog" aria-live="polite">
  {#key searching}<CatalogScene {searching} />{/key}
  <StatusMessage {title} {description} compact>
    {#snippet filters()}
      {#if chips.length && !pastEnd}
        <div class="chips">
          {#each chips as chip}
            <button
              type="button"
              aria-label={(chip.search ? 'Очистить поиск: ' : 'Снять фильтр: ') + chip.label}
              onclick={() => navigate(chip.remove)}
            >
              {#if chip.search}<Icon name="search" size={14} />{/if}
              <span>{chip.label}</span><Icon name="close" size={14} />
            </button>
          {/each}
        </div>
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if pastEnd}
        <button class="primary" onclick={() => navigate({ page: null })}>
          <Icon name="arrow-left" />На первую страницу
        </button>
      {:else if onlyTags}
        <button class="primary" onclick={() => navigate({ tags: null, excluded_tags: null })}>
          <Icon name="filter" />Искать без тегов
        </button>
      {:else if searching}
        <a class="primary" href={resetHref}>
          <Icon name="close" />{q.name
            ? chips.length === 1
              ? 'Очистить поиск'
              : 'Очистить поиск и фильтры'
            : 'Сбросить фильтры'}
        </a>
      {:else if q.author}
        {#if game}<a class="primary" href={gameFilterLink(page.url)}>Все игры автора</a>{/if}
        <a href={catalogHref} class:primary={!game}><Icon name="grid" />В общий каталог</a>
      {:else}
        {#if canCreate}<a
            class="primary"
            href={'/' + q.kind + '/add' + (game ? '?game=' + game.id : '')}
          >
            <Icon name="plus" />{createLabel}
          </a>{/if}
        {#if pack}
          <a class:primary={!canCreate} href={'/?kind=mod' + (game ? '&game=' + game.id : '')}>
            <Icon name="grid" size={16} />Моды{game ? ' ' + game.name : ''}
          </a>
        {:else if q.kind === 'mod'}
          <a class:primary={!canCreate} href="/?kind=game"><Icon name="grid" />Выбрать игру</a>
        {:else if !canCreate}
          <a class="primary" href="/?kind=mod"><Icon name="grid" />Все моды</a>
        {/if}
      {/if}
    {/snippet}
  </StatusMessage>
</section>

<style>
  .empty-catalog {
    container-type: inline-size;
    overflow: clip;
    padding: clamp(8px, 4vh - 16px, 46px) 0 12px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    justify-content: center;
    max-width: 100%;
    margin-top: 18px;
  }
  .chips button {
    min-width: 0;
    max-width: 100%;
    background: #20252c;
    border-color: #384451;
    padding: 5px 9px;
    font-size: 14px;
    line-height: 1.35;
  }
  .chips button:hover {
    background: #2b3848;
    border-color: #58749c;
  }
  .chips button :global(svg) {
    flex: none;
    color: var(--link);
  }
  .chips span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 912px) {
    .empty-catalog {
      padding-block: clamp(4px, 4vh - 24px, 26px) 8px;
    }
    .chips {
      margin-top: 12px;
      gap: 5px;
    }
    .chips button {
      gap: 4px;
      padding-inline: 7px;
      font-size: 13px;
      min-height: 34px;
    }
  }
</style>
