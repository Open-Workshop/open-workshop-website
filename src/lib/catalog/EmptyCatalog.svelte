<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { Session } from '#lib/api/types.ts';
  import { page } from '$app/state';
  import Icon from '#lib/ui/Icon.svelte';
  import CatalogScene from '#lib/ui/status/CatalogScene.svelte';
  import StatusMessage from '#lib/ui/status/StatusMessage.svelte';
  import { filterChips } from './empty.ts';
  import type { fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  import { gameFilterLink, type CatalogQuery } from './query.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  const { t, current } = useLanguage();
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
  let chips = $derived(
    filterChips(
      q,
      data.tags.map((tag) => ({ id: tag.id, name: localizedName(tag, current()) })),
      data.genres.map((genre) => ({ id: genre.id, name: localizedName(genre, current()) })),
      data.dependencyOptions,
      t,
    ),
  );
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
    pack ? t('Создать модпак') : q.kind === 'mod' ? t('Загрузить мод') : t('Создать игру'),
  );
  let catalogHref = $derived('/?kind=' + q.kind + (game ? '&game=' + game.id : ''));
  let title = $derived(
    pastEnd
      ? t('На этой странице нет результатов')
      : searching
        ? t('Ничего не найдено')
        : pack
          ? t('Модпаков пока нет')
          : q.kind === 'game'
            ? t('Игр пока нет')
            : t('Модов пока нет'),
  );
  let description = $derived.by(() => {
    if (pastEnd) return t('Перейдите на первую страницу с текущими фильтрами.');
    if (onlyTags)
      return q.name
        ? t('Снимите один из тегов или измените запрос.')
        : t('Попробуйте снять один из тегов.');
    if (searching)
      return q.name
        ? chips.length === 1
          ? t('Измените запрос или очистите поиск.')
          : t('Снимите фильтр или измените запрос.')
        : t('Попробуйте снять один из фильтров.');
    if (q.author) return t('У автора пока нет доступных публикаций в этом разделе.');
    if (pack && canCreate)
      return game
        ? t('Соберите первый модпак для {0} из любимых модов.', game.name)
        : t('Соберите первый модпак из любимых модов.');
    if (pack)
      return game
        ? t('Пока можно выбрать отдельные моды для {0}.', game.name)
        : t('Пока можно выбрать отдельные моды.');
    if (canCreate)
      return game
        ? t('Загрузите первый мод для {0}.', game.name)
        : t('Добавьте первую публикацию в этот раздел.');
    return game ? t('Попробуйте выбрать другую игру.') : t('Загляните сюда позже.');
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
              aria-label={(chip.search ? t('Очистить поиск: ') : t('Снять фильтр: ')) + chip.label}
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
          <Icon name="arrow-left" />{t('На первую страницу')}
        </button>
      {:else if onlyTags}
        <button class="primary" onclick={() => navigate({ tags: null, excluded_tags: null })}>
          <Icon name="filter" />{t('Искать без тегов')}
        </button>
      {:else if searching}
        <a class="primary" href={resetHref}>
          <Icon name="close" />{q.name
            ? chips.length === 1
              ? t('Очистить поиск')
              : t('Очистить поиск и фильтры')
            : t('Сбросить фильтры')}
        </a>
      {:else if q.author}
        {#if game}<a class="primary" href={gameFilterLink(page.url)}>{t('Все игры автора')}</a>{/if}
        <a href={catalogHref} class:primary={!game}><Icon name="grid" />{t('В общий каталог')}</a>
      {:else}
        {#if canCreate}<a
            class="primary"
            href={'/' + q.kind + '/add' + (game ? '?game=' + game.id : '')}
          >
            <Icon name="plus" />{createLabel}
          </a>{/if}
        {#if pack}
          <a class:primary={!canCreate} href={'/?kind=mod' + (game ? '&game=' + game.id : '')}>
            <Icon name="grid" size={16} />{game ? t('Моды {0}', game.name) : t('Моды')}
          </a>
        {:else if q.kind === 'mod'}
          <a class:primary={!canCreate} href="/?kind=game">
            <Icon name="grid" />{t('Выбрать игру')}
          </a>
        {:else if !canCreate}
          <a class="primary" href="/?kind=mod"><Icon name="grid" />{t('Все моды')}</a>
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
