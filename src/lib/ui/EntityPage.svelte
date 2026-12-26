<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { loadEntity } from '#lib/server/entity.server.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import type { Session, Mod, Modpack, Game, CatalogCard } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import Icon from './Icon.svelte';
  import Avatar from './Avatar.svelte';
  import { track } from '#lib/analytics.ts';
  import { groupTags, localizedName } from '#lib/tag-groups.ts';
  import { snapshot } from '$app/navigation';
  import { onDestroy } from 'svelte';
  import { createImageViewer } from './image-viewer';
  const { current: language, t, formatNumber, formatSize, dateLabel, plural } = useLanguage();
  let {
    data,
    config,
    session,
  }: { data: Awaited<ReturnType<typeof loadEntity>>; config: PublicConfig; session: Session } =
    $props();
  let mod = $derived(data.kind === 'mod' ? (data.entity as Mod) : null);
  let pack = $derived(data.kind === 'modpack' ? (data.entity as Modpack) : null);
  let game = $derived(data.kind === 'game' ? (data.entity as Game) : null);
  let item = $derived(mod ?? pack);
  let sourceLinks = $derived.by(() => {
    const links: { label: string; url: string }[] = [];
    if (mod?.git_url) links.push({ label: 'Git', url: mod.git_url });
    if (data.entity.source.toLowerCase() === 'steam' && data.entity.source_id) {
      const id = encodeURIComponent(data.entity.source_id);
      links.push(
        game
          ? { label: 'Steam', url: 'https://store.steampowered.com/app/' + id + '/' }
          : {
              label: 'Steam Workshop',
              url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=' + id,
            },
      );
    }
    return links;
  });
  let canEdit = $derived(Object.values(data.permissions.edit).some((right) => right.value));
  let activeImage = $state(0);
  let thumbnails = $state<HTMLDivElement>();
  const imageViewer = createImageViewer();
  onDestroy(() => {
    imageViewer.destroy();
    downloadGeneration++;
  });
  function selectImage(index: number) {
    if (!images.length) return;
    activeImage = (index + images.length) % images.length;
    if (!thumbnails) return;
    const thumb = thumbnails.children[activeImage];
    if (!thumb) return;
    const rect = thumb.getBoundingClientRect();
    const strip = thumbnails.getBoundingClientRect();
    const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
    if (rect.left < strip.left) thumbnails.scrollBy({ left: (rect.left - strip.left) / zoom });
    else if (rect.right > strip.right)
      thumbnails.scrollBy({ left: (rect.right - strip.right) / zoom });
  }
  function openGallery() {
    const urls = images.length ? images.map((image) => image.url) : [data.card.logo];
    imageViewer.open(urls, activeImage, data.entity.name, selectImage);
  }
  let activeTab = $state('tags');
  let selected = $state<number[]>([]);
  let selectedVote = $state<number | null>(null);
  let newRating = $state<number | null>(null);
  let newCount = $state<number | null>(null);
  let rating = $derived(newRating ?? item?.rating ?? 0);
  let count = $derived(newCount ?? item?.votes_count ?? 0);
  let message = $state('');
  let downloadProgress = $state<{ started: number; total: number } | null>(null);
  let downloading = $state(false);
  let downloadGeneration = 0;
  let voting = $state(false);
  let previousEntity = '';
  snapshot({
    capture: () => ({ selected: $state.snapshot(selected), activeImage, activeTab }),
    restore: (saved) => {
      previousEntity = data.kind + ':' + data.entity.id;
      selected = saved.selected.filter((id) => data.packMods.some((card) => card.id === id));
      activeImage = saved.activeImage;
      activeTab = saved.activeTab;
    },
  });
  $effect(() => {
    const key = data.kind + ':' + data.entity.id;
    if (previousEntity !== key) {
      imageViewer.destroy();
      imageViewer.clear();
      previousEntity = key;
      selected = data.packMods.map((card) => card.id);
      activeImage = 0;
      activeTab = 'tags';
      message = '';
      downloadProgress = null;
      downloading = false;
      downloadGeneration++;
    }
    selectedVote = item?.current_vote ?? null;
    newRating = null;
    newCount = null;
  });
  let images = $derived(
    data.resources
      .filter((resource) => ['logo', 'screenshot', 'image'].includes(resource.type))
      .sort((a, b) => Number(b.type === 'logo') - Number(a.type === 'logo')),
  );
  let tagGroups = $derived(groupTags(data.entity.tags ?? [], t('Основные'), language()));
  let downloadAllowed = $derived(data.canDownload);
  let mandatoryDependencies = $derived(
    mod?.dependencies?.items.filter((dep) => !dep.optional).length ?? 0,
  );
  let selectedArchiveSize = $derived(
    data.packMods
      .filter((card) => selected.includes(card.id))
      .reduce((total, card) => total + (card.sizeDirect ?? 0), 0),
  );
  function goDependencies() {
    activeTab = 'dependencies';
    document
      .getElementById('entity-information')
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
  }
  async function vote(value: -1 | 1) {
    if (!data.canVote || voting || !item) return;
    voting = true;
    message = '';
    const key = data.kind + ':' + data.entity.id;
    const body = { value: (selectedVote === value ? 0 : value) as -1 | 0 | 1 };
    try {
      const client = managerClient(config);
      const response = mod
        ? checked(
            await client.PUT('/mods/{mod_id}/rating', {
              params: { path: { mod_id: mod.id } },
              body,
            }),
          )
        : checked(
            await client.PUT('/modpacks/{modpack_id}/rating', {
              params: { path: { modpack_id: pack!.id } },
              body,
            }),
          );
      if (key !== data.kind + ':' + data.entity.id) return;
      selectedVote = body.value;
      if (response && 'rating' in response) newRating = Number(response.rating);
      if (response && 'votes_count' in response) newCount = Number(response.votes_count);
    } catch (cause) {
      if (key === data.kind + ':' + data.entity.id)
        message = cause instanceof Error ? cause.message : t('Ошибка сохранения');
    } finally {
      voting = false;
    }
  }
  async function downloadSelected() {
    if (downloading || !selected.length) return;
    downloading = true;
    const ids = [...selected];
    const generation = ++downloadGeneration;
    downloadProgress = { started: 0, total: ids.length };
    track('modpack_download_click', {
      modpack_id: String(data.entity.id),
      selected_count: ids.length,
    });
    try {
      for (const id of ids) {
        if (generation !== downloadGeneration) return;
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.src = '/mod/' + id + '/download';
        frame.tabIndex = -1;
        document.body.append(frame);
        setTimeout(() => frame.remove(), config.modpackDownloadFrameTtlMs);
        downloadProgress = { started: downloadProgress!.started + 1, total: ids.length };
        await new Promise((resolve) => setTimeout(resolve, config.modpackDownloadIntervalMs));
      }
    } finally {
      if (generation === downloadGeneration) downloading = false;
    }
  }
</script>

{#snippet relationRows(cards: CatalogCard[], type: string, total = cards.length)}
  {#if cards.length}
    <div class="relations">
      {#each cards as card (card.id)}
        <a href={'/mod/' + card.id}>
          <img src={card.logo} alt="" loading="lazy" />
          <div>
            <strong>
              {card.name}
            </strong>{#if type === 'dependencies' && mod?.dependencies?.items.find((dep) => dep.mod_id === card.id)?.optional}<small>
                {t('Необязательная зависимость')}
              </small>{:else}<small>{formatSize(card.sizeDirect)}</small>{/if}
          </div>
          <Icon name="chevron" />
        </a>
      {/each}
    </div>
  {:else if total === 0}<p class="muted">{t('Нет')}</p>{/if}
  {#if total > cards.length}<p class="muted">{t('Недоступно:')} {total - cards.length}</p>{/if}
{/snippet}
{#snippet authorRows()}
  {#if data.authors.length}<div class="authors">
      {#each data.authors as author (author.id)}<a href={'/user/' + author.id}>
          <Avatar profile={author.profile} manager={config.manager} size={39} />
          <div>
            <strong>{author.profile?.username ?? t('Пользователь #{0}', author.id)}</strong><small>
              {author.owner ? t('Владелец') : t('Автор')}
            </small>
          </div>
        </a>{/each}
    </div>{:else}<p class="muted">{t('Авторы не указаны')}</p>{/if}
{/snippet}
{#snippet tagList()}
  {#each tagGroups as group (group.id)}
    <details class="tag-group" open={data.kind !== 'game' || group.id === null}>
      <summary>{group.name}<span>{group.tags.length}</span></summary>
      <div class="chips">
        {#each group.tags as tag (tag.id)}
          <a
            class="tag"
            href={'/?kind=' +
              (data.kind === 'game' ? 'mod' : data.kind) +
              '&game=' +
              tag.game_id +
              '&tags=' +
              tag.id}
          >
            {tag.name}
          </a>
        {/each}
      </div>
    </details>
  {:else}<span class="muted">{t('Тегов нет')}</span>{/each}
{/snippet}
<main class="content-width entity-page">
  <div class="breadcrumbs">
    <a href="/">{t('Каталог')}</a><Icon name="chevron" size={13} />{#if data.game}<a
        href={'/?kind=mod&game=' + data.game.id}
      >
        {data.game.name}
      </a><Icon name="chevron" size={13} />{/if}<span>{data.entity.name}</span>
  </div>
  <div class="entity-heading">
    <div>
      <h1>{data.entity.name}</h1>
      <div class="meta-line">
        {#if item}<span title={t('Скачивания')}>
            <Icon name="download" />{formatNumber(item.downloads)}
          </span>{/if}
        {#if game}<span>
            {formatNumber(game.mods_count)}
            {plural(game.mods_count ?? 0, t('мод'), t('мода'), t('модов'))}
          </span>{/if}{#if item?.adult}<span class="tag"> 18+ </span>{/if}
      </div>
    </div>
    <div class="dates">
      {#if data.entity.created_at}<div title={dateLabel(data.entity.created_at)}>
          {t('Создано')} <strong>{dateLabel(data.entity.created_at).split(' · ')[0]}</strong>
        </div>{/if}
      {#if item && (mod?.file_updated_at ?? item.updated_at)}<div
          title={dateLabel(mod?.file_updated_at ?? item.updated_at)}
        >
          {t('Обновлено')}
          <strong>
            {dateLabel(mod?.file_updated_at ?? item.updated_at).split(' · ')[0]}
          </strong>
        </div>{/if}
    </div>
    {#if canEdit}<a class="edit-link" href={'/' + data.kind + '/' + data.entity.id + '/edit'}>
        <Icon name="edit" />{t('Редактировать')}
      </a>{/if}
  </div>
  <div class="detail-grid" class:pack-page={Boolean(pack)}>
    <div class="main-content">
      <div class="gallery">
        <div class="hero-stage">
          <button class="hero-button" onclick={openGallery} aria-label={t('Увеличить изображение')}>
            <img
              class="hero"
              src={images[activeImage]?.url ?? data.card.logo}
              alt={data.entity.name}
              onload={imageViewer.remember}
            />
          </button>
          {#if images.length > 1}
            <button
              type="button"
              class="hero-arrow previous"
              aria-label={t('Предыдущее изображение')}
              onclick={() => selectImage(activeImage - 1)}
            >
              <Icon name="chevron" size={22} />
            </button>
            <button
              type="button"
              class="hero-arrow next"
              aria-label={t('Следующее изображение')}
              onclick={() => selectImage(activeImage + 1)}
            >
              <Icon name="chevron" size={22} />
            </button>
          {/if}
        </div>
        {#if images.length > 1}<div class="thumbnails" bind:this={thumbnails}>
            {#each images as image, index (image.id)}<button
                class:active={index === activeImage}
                aria-label={t('Изображение ') + (index + 1)}
                aria-pressed={index === activeImage}
                onclick={() => selectImage(index)}
              >
                <img src={image.url} alt="" loading="lazy" onload={imageViewer.remember} />
              </button>{/each}
          </div>{/if}
      </div>
      {#if !pack}<div class="mobile-actions">{@render actions(true)}</div>{/if}
      {#if pack}<section class="panel pack-list" id="pack-contents">
          <div class="split-heading">
            <h2>{t('Состав модпака')}</h2>
            <button
              onclick={() =>
                (selected =
                  selected.length === data.packMods.length
                    ? []
                    : data.packMods.map((card) => card.id))}
            >
              {selected.length === data.packMods.length ? t('Снять выбор') : t('Выбрать все')}
            </button>
          </div>
          <div class="pack-summary">
            <span>{t('Выбрано {0} из {1}', selected.length, data.packMods.length)}</span><strong>
              {formatSize(selectedArchiveSize)}
            </strong>
          </div>
          <button
            class="primary pack-download"
            disabled={!selected.length || downloading}
            onclick={downloadSelected}
          >
            <Icon name="download" />{downloading
              ? t('Запрошено {0} из {1}', downloadProgress?.started, downloadProgress?.total)
              : t('Скачать выбранные ({0})', selected.length)}
          </button>
          {#each data.packMods as card (card.id)}<label class="pack-row">
              <input
                type="checkbox"
                checked={selected.includes(card.id)}
                onchange={() => toggle(card.id)}
              /><img src={card.logo} alt="" /><a href={'/mod/' + card.id}>{card.name}</a><span>
                {formatSize(card.sizeDirect)}
              </span>
            </label>{/each}
          {#if data.packEntries.length > data.packMods.length}<p class="muted">
              {t('Недоступно модов:')}
              {data.packEntries.length - data.packMods.length}
            </p>{/if}
          {#if downloadProgress}<p class="muted" role="status">
              {t('Запрошено {0} из {1}', downloadProgress.started, downloadProgress.total)}{t(
                '. Если браузер блокирует несколько скачиваний, разрешите их или скачайте архивы со страниц модов.',
              )}
            </p>{/if}
        </section>{/if}
      <section class="description-panel">
        <h2>{t('Описание')}</h2>
        <div class="description">
          {@html data.description || data.shortHtml || t('<p>Описание отсутствует.</p>')}
        </div>
      </section>
    </div>
    {#if item}<div class="mobile-rating panel action-panel">{@render ratingSection()}</div>{/if}
    <aside class="right-column">
      <div class="desktop-actions">{@render actions()}</div>
      <section class="panel details" id="entity-information">
        {#if game?.genres?.length}
          <div class="info-section genres">
            <h3>{t('Жанры')}</h3>
            <div class="chips">
              {#each game.genres as genre (genre.id)}
                <a class="tag" href={'/?kind=game&genres=' + genre.id}>
                  {localizedName(genre, language())}
                </a>
              {/each}
            </div>
          </div>
        {/if}
        <div class="mobile-tabs" role="navigation" aria-label={t('Информация')}>
          {#each [['tags', t('Теги')], ['authors', t('Авторы')], ...(mod ? [['dependencies', t('Зависимости') + (mandatoryDependencies ? ' (' + mandatoryDependencies + ')' : '')], ['conflicts', t('Конфликты')], ['plugins', t('Плагины')]] : []), ...(sourceLinks.length ? [['links', t('Ссылки')]] : [])] as [key, label]}<button
              class:active={activeTab === key}
              aria-pressed={activeTab === key}
              onclick={() => (activeTab = key)}
            >
              {label}
            </button>{/each}
        </div>
        <div class:active={activeTab === 'tags'} class="info-section">
          <h3>{t('Теги')}</h3>
          {#key data.kind + ':' + data.entity.id}{@render tagList()}{/key}
        </div>
        <div class:active={activeTab === 'authors'} class="info-section">
          <h3>{t('Авторы')}</h3>
          {@render authorRows()}
        </div>
        {#if mod}
          <div class:active={activeTab === 'dependencies'} class="info-section">
            <h3>
              {t('Зависимости')} <span>{mod.dependencies?.count ?? data.dependencies.length}</span>
            </h3>
            {@render relationRows(
              data.dependencies,
              'dependencies',
              mod.dependencies?.count ?? data.dependencies.length,
            )}
          </div>
          <div class:active={activeTab === 'conflicts'} class="info-section">
            <h3>{t('Конфликты')} <span>{mod.conflicts?.count ?? data.conflicts.length}</span></h3>
            {@render relationRows(
              data.conflicts,
              'conflicts',
              mod.conflicts?.count ?? data.conflicts.length,
            )}
          </div>
          <div class:active={activeTab === 'plugins'} class="info-section">
            <h3>{t('Плагины')} <span>{data.pluginsTotal}</span></h3>
            {@render relationRows(
              data.plugins,
              'plugins',
            )}{#if data.pluginsTotal > data.plugins.length}<a
                class="all-plugins"
                href={'/?kind=mod&game=' + mod.game_id + '&dependencies=' + mod.id}
              >
                {t('Все плагины')}
                <Icon name="chevron" size={16} />
              </a>{/if}
          </div>
        {/if}
        {#if sourceLinks.length}<div class:active={activeTab === 'links'} class="info-section">
            <h3>{t('Ссылки')}</h3>
            {#each sourceLinks as link (link.url)}<a
                class="source"
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="link" />{link.label}
              </a>{/each}
          </div>{/if}
      </section>
    </aside>
  </div>
</main>
{#snippet ratingSection()}
  {#if item}
    <div class="rating">
      <div>
        <h3>{t('Рейтинг')}</h3>
        {#if count > 0}<strong>{rating}%</strong> <span>{t('положительных')}</span><small>
            {formatNumber(count)}
            {plural(count, t('оценка'), t('оценки'), t('оценок'))}
          </small>
        {:else}<small>{t('Нет оценок')}</small>{/if}
      </div>
      <div class="vote-buttons">
        <button
          class:active={selectedVote === 1}
          aria-pressed={selectedVote === 1}
          title={t('Нравится')}
          aria-label={t('Нравится')}
          disabled={!data.canVote || voting}
          onclick={() => vote(1)}
        >
          <Icon name="up" />
        </button><button
          class:active={selectedVote === -1}
          aria-pressed={selectedVote === -1}
          title={t('Не нравится')}
          aria-label={t('Не нравится')}
          disabled={!data.canVote || voting}
          onclick={() => vote(-1)}
        >
          <Icon name="down" />
        </button>
      </div>
    </div>
    {#if count > 0}<div class="rating-bar"><span style:width={rating + '%'}></span></div>{/if}
    {#if !session.authenticated}<a class="login-hint" href="/login">
        <Icon name="user" size={19} />
        <span><strong>{t('Войдите')}</strong>{t(', чтобы поставить оценку')}</span>
        <Icon name="chevron" size={16} />
      </a>{/if}
  {/if}
{/snippet}
{#snippet actions(mobile = false)}
  <section class="panel action-panel">
    {#if mod}
      <h2>{t('Скачать мод')}</h2>
      {#if downloadAllowed}<a
          class="primary download"
          href={'/mod/' + mod.id + '/download'}
          data-sveltekit-reload
          onclick={() => track('mod_download_click', { mod_id: String(mod!.id) })}
        >
          <Icon name="download" size={21} /><span>{t('Скачать архив')}</span><strong
            class="download-size"
          >
            {formatSize(mod.size_direct)}
          </strong>
        </a>{:else}<button class="primary download" disabled>
          <Icon name="download" />{t('Скачивание недоступно')}
        </button>{/if}
      {#if mandatoryDependencies}<button class="dependency-shortcut" onclick={goDependencies}>
          <Icon name="conflict" />{t('Обязательные зависимости:')}
          {mandatoryDependencies}<Icon name="chevron" size={16} />
        </button>{/if}
      <div class="download-sizes">
        <div>
          <small><Icon name="torrent" size={15} />{t('Через торрент')}</small>
          <strong>{formatSize(mod.size_torrent)}</strong>
        </div>
        <div>
          <small><Icon name="package" size={15} />{t('После распаковки')}</small>
          <strong>{formatSize(mod.size_unpacked)}</strong>
        </div>
      </div>
    {:else if pack}<a class="primary download" href="#pack-contents">
        {t('Выбрать моды (')}{data.packMods.length})<Icon name="chevron" />
      </a>
    {:else if game}<a class="primary download" href={'/?kind=mod&game=' + game.id}>
        {t('Моды игры')}<Icon name="chevron" />
      </a>{/if}
    {#if !mobile}{@render ratingSection()}{/if}
    {#if message}<p class="error-text">{message}</p>{/if}
  </section>
{/snippet}

<style>
  .hero-button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    cursor: zoom-in;
  }
  .hero-stage {
    position: relative;
    aspect-ratio: 16 / 9;
    max-height: 500px;
  }
  .hero-button {
    height: 100%;
  }
  .hero-stage .hero {
    height: 100%;
    max-height: none;
    object-fit: contain;
  }
  .hero-arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    border: 1px solid #ffffff50;
    background: #111214c9;
    color: #fff;
    border-radius: 50%;
    width: 38px;
    height: 38px;
    padding: 0;
  }
  .hero-arrow:hover:enabled {
    background: #111214;
  }
  .hero-arrow.previous {
    left: 9px;
  }
  .hero-arrow.previous :global(svg) {
    transform: rotate(180deg);
  }
  .hero-arrow.next {
    right: 9px;
  }
  :global(.pswp__button:hover:enabled) {
    background: #ffffff20;
  }
  .action-panel.mobile-rating {
    display: none;
  }
  .dependency-shortcut {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--link);
    font-size: 13px;
    width: 100%;
  }
  .pack-summary {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding-block: 12px;
    color: var(--secondary);
  }
  #entity-information,
  #pack-contents {
    scroll-margin-top: 130px;
  }
  .entity-page {
    max-width: 1460px;
  }
  .entity-heading {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    margin-bottom: 20px;
  }
  .entity-heading > div:first-child {
    flex: 1;
    min-width: 0;
  }
  .entity-heading h1 {
    overflow-wrap: anywhere;
    font-size: 32px;
  }
  .meta-line {
    display: flex;
    align-items: center;
    gap: 19px;
    flex-wrap: wrap;
    font-size: 14px;
    color: var(--secondary);
    margin-top: 10px;
  }
  .meta-line span {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .dates {
    font-size: 13px;
    color: var(--muted);
    text-align: right;
    line-height: 1.55;
  }
  .dates strong {
    display: inline;
    color: var(--text);
    font-weight: 400;
  }
  .edit-link {
    display: flex;
    gap: 5px;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 7px 10px;
  }
  .detail-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 32%);
    gap: 24px;
    align-items: start;
  }
  .entity-heading {
    border-bottom: 1px solid var(--border);
    padding-bottom: 14px;
  }
  .download-sizes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .download-sizes > div {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 3px;
  }
  .download-sizes small {
    color: var(--muted);
    font-size: 12px;
    display: flex;
    align-items: center;
    align-self: start;
    gap: 5px;
  }
  .download-sizes strong {
    font-size: 21px;
  }
  .download-size {
    flex: none;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 380px) {
    .download:has(.download-size) {
      padding: 9px 10px;
      gap: 7px;
      font-size: 13px;
    }
  }
  @media (min-width: 913px) {
    .right-column {
      border-left: 1px solid var(--border);
      padding-left: 24px;
      gap: 5px;
    }
    .right-column .action-panel,
    .right-column .details {
      background: transparent;
      border: 0;
      padding: 0;
    }
    .right-column .info-section {
      padding: 14px 0;
    }
    .right-column .info-section:first-of-type {
      border-top: 1px solid var(--border);
    }
    .right-column .rating {
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }
  }
  .main-content,
  .right-column {
    display: grid;
    gap: 18px;
    min-width: 0;
  }
  .gallery {
    border-radius: 5px;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .hero {
    display: block;
    width: 100%;
    max-height: 500px;
    min-height: 180px;
    object-fit: contain;
    background: #101112;
  }
  .thumbnails {
    display: flex;
    gap: 7px;
    overflow: auto;
    padding: 8px;
  }
  .thumbnails button {
    padding: 0;
    flex: none;
    width: 108px;
    height: 62px;
    overflow: hidden;
  }
  .thumbnails button.active {
    border-color: var(--focus);
  }
  .thumbnails img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .description-panel {
    padding: 0 4px 12px;
  }
  .description-panel h2 {
    margin-bottom: 12px;
  }
  .action-panel {
    display: grid;
    gap: 14px;
  }
  .download {
    width: 100%;
    min-height: 45px;
    padding: 11px 14px;
    display: flex;
    justify-content: center;
    gap: 12px;
  }
  .download span {
    flex: 1;
    text-align: left;
  }
  .rating {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
  .rating strong {
    font-size: 24px;
    color: var(--success);
  }
  .rating small {
    display: block;
    color: var(--muted);
  }
  .rating span {
    font-size: 13px;
    color: var(--secondary);
  }
  .vote-buttons {
    display: flex;
    gap: 6px;
  }
  .vote-buttons button {
    width: 42px;
    height: 37px;
    padding: 0;
  }
  .vote-buttons .active {
    border-color: var(--success);
    color: var(--success);
  }
  .vote-buttons button.active:last-child {
    border-color: var(--danger);
    color: var(--danger);
  }
  .pack-download {
    margin-top: 12px;
    width: 100%;
  }
  .rating-bar {
    height: 5px;
    border-radius: 4px;
    background: var(--line);
    overflow: hidden;
  }
  .rating-bar span {
    display: block;
    background: var(--success);
    height: 100%;
  }
  .login-hint {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--card);
    color: var(--text);
    font-size: 14px;
  }
  .login-hint span {
    flex: 1;
    min-width: 0;
  }
  .login-hint strong {
    color: var(--link);
  }
  .login-hint:hover {
    background: var(--control);
    border-color: var(--focus);
  }
  .details {
    padding: 0;
    min-width: 0;
    overflow: hidden;
  }
  .info-section {
    padding: 14px 15px;
    border-bottom: 1px solid var(--border);
    display: grid;
    gap: 9px;
  }
  .info-section:last-child {
    border-bottom: 0;
  }
  .info-section h3 {
    display: flex;
    justify-content: space-between;
  }
  .info-section h3 span {
    color: var(--muted);
    font-weight: 400;
  }
  .tag-group {
    min-width: 0;
  }
  .tag-group summary {
    cursor: pointer;
    color: var(--secondary);
    padding: 6px 8px;
    border-radius: 4px;
  }
  .tag-group summary:hover {
    background: var(--control);
    color: var(--text);
  }
  .tag-group summary span {
    float: right;
    color: var(--muted);
    font-size: 13px;
  }
  .tag-group .chips {
    margin: 6px 0 8px;
  }
  .authors,
  .relations {
    display: grid;
    gap: 7px;
  }
  .authors a,
  .relations a {
    display: flex;
    gap: 9px;
    align-items: center;
    min-width: 0;
  }
  .authors small,
  .relations small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  .relations img {
    width: 65px;
    height: 39px;
    object-fit: contain;
    background: var(--background);
    border-radius: 4px;
  }
  .relations a div {
    flex: 1;
    min-width: 0;
  }
  .relations strong {
    display: block;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .source {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--link);
  }
  .all-plugins {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 9px 10px;
    border: 1px solid var(--line);
    background: var(--surface);
    color: var(--link);
  }
  .all-plugins:hover {
    border-color: var(--link);
  }
  .mobile-actions,
  .mobile-tabs {
    display: none;
  }
  .pack-list .split-heading {
    margin-bottom: 8px;
  }
  .pack-row {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 7px 0;
    border-bottom: 1px solid var(--border);
  }
  .pack-row img {
    width: 64px;
    height: 40px;
    object-fit: contain;
  }
  .pack-row a {
    flex: 1;
    min-width: 0;
  }
  .pack-row span {
    color: var(--muted);
    font-size: 13px;
  }
  @media (max-width: 480px) {
    .pack-row {
      display: grid;
      grid-template-columns: auto 48px minmax(0, 1fr);
      gap: 3px 8px;
    }
    .pack-row input {
      grid-row: 1/3;
    }
    .pack-row img {
      grid-row: 1/3;
      width: 48px;
    }
    .pack-row a {
      grid-column: 3;
      grid-row: 1;
    }
    .pack-row span {
      grid-column: 3;
      grid-row: 2;
    }
    .pack-summary {
      padding: 7px 0;
    }
    .pack-list .split-heading h2 {
      font-size: 18px;
    }
    .pack-list .split-heading button {
      font-size: 13px;
      padding: 6px;
    }
  }
  @media (max-width: 912px) {
    .main-content,
    .right-column {
      display: contents;
    }
    .mobile-actions {
      order: 1;
    }
    .gallery {
      order: 2;
    }
    .pack-page .pack-list {
      order: 1;
    }
    .pack-page .gallery {
      order: 2;
    }
    .action-panel.mobile-rating {
      display: grid;
      order: 5;
    }
    .mobile-rating .rating {
      padding: 0;
      border: 0;
    }

    .description-panel {
      order: 3;
    }
    .pack-page .description-panel {
      order: 4;
    }
    .details {
      order: 6;
    }
    .entity-heading {
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .entity-heading > div:first-child {
      flex-basis: 100%;
    }
    .entity-heading h1 {
      font-size: 25px;
    }
    .meta-line {
      gap: 10px;
      font-size: 12px;
      margin: 6px 0;
    }
    .meta-line :global(svg) {
      width: 15px;
    }
    .dates {
      flex-wrap: wrap;
      display: flex;
      gap: 12px;
      text-align: left;
      font-size: 11px;
    }
    .edit-link {
      font-size: 12px;
      margin-left: auto;
    }
    .detail-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }
    .main-content,
    .right-column {
      gap: 12px;
    }
    .hero {
      max-height: 280px;
      min-height: 130px;
    }
    .thumbnails button {
      width: 79px;
      height: 48px;
    }
    .desktop-actions {
      display: none;
    }
    .mobile-actions {
      display: block;
    }
    .mobile-actions .action-panel {
      padding: 12px;
      gap: 9px;
    }
    .mobile-actions .action-panel h2 {
      display: none;
    }
    .mobile-actions .download-sizes strong {
      font-size: 17px;
    }
    .mobile-actions .download-sizes {
      gap: 8px;
    }
    .mobile-tabs {
      display: flex;
      min-width: 0;
      max-width: 100%;
      flex-wrap: wrap;
      gap: 5px;
      padding: 7px;
      border-bottom: 1px solid var(--border);
    }
    .mobile-tabs button {
      border: 0;
      white-space: nowrap;
      font-size: 13px;
      border-radius: 0;
      padding: 7px;
    }
    .mobile-tabs .active {
      border-bottom: 2px solid var(--accent);
    }
    .info-section {
      display: none;
    }
    .info-section.genres,
    .info-section.active {
      display: grid;
    }
    .info-section.active > h3 {
      display: none;
    }
    .description-panel {
      padding: 0;
    }
    .breadcrumbs {
      font-size: 12px;
      margin-bottom: 10px;
    }
  }
</style>
