<script lang="ts">
  import SeparateRequirements from '#lib/modpack/SeparateRequirements.svelte';
  import { page } from '$app/state';
  import { selectionUrl } from '#lib/builds/selection.ts';
  import BuildSelect from '#lib/builds/BuildSelect.svelte';
  import Files from '#lib/builds/Files.svelte';
  import { relationCatalogLink, type RelationCategory } from '#lib/catalog/query.ts';
  import { rulesOf, tagsFor, labels, relationKind } from '#lib/builds/files.ts';
  import type { M } from '#lib/api/types.ts';
  let showFiles = $state(false);
  function openFiles() {
    showFiles = true;
  }
  const mobile = new MediaQuery('(max-width:912px)');
  import { MediaQuery } from 'svelte/reactivity';
  let fileTags = $state.raw<M['TagRead'][]>([]);

  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import TranslatedDescription from './TranslatedDescription.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { loadEntity } from '#lib/server/entity.server.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import type { Session, Mod, Modpack, Game, CatalogCard } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import Icon from './Icon.svelte';
  import VoteControl from './VoteControl.svelte';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import { track } from '#lib/analytics.ts';
  import { groupTags, localizedName } from '#lib/tag-groups.ts';
  import { goto, snapshot } from '$app/navigation';
  import { onDestroy, tick } from 'svelte';
  import { createImageViewer } from './image-viewer';
  const {
    current: language,
    dateLabel,
    t,
    formatNumber,
    formatSize,
    entityDates,
    plural,
  } = useLanguage();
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
  let file = $derived(data.file);
  // Pin a default or build-only link once without reloading the same page.
  $effect(() => {
    if (!file || page.params.id !== String(mod?.id)) return;
    const current = page.shallow?.url ?? page.url;
    if (current.searchParams.has('version') && current.searchParams.has('build')) return;
    void goto(selectionUrl(current.href, file), {
      shallow: true,
      replace: true,
      state: page.state,
    });
  });
  function chooseFile(next: { id: number; version_id: number }) {
    if (file?.id === next.id) return;
    const url = selectionUrl((page.shallow?.url ?? page.url).href, next);
    if (page.data.readOnlyCrawler) location.assign(url.href);
    else void goto(url, { reset: false });
  }
  let rules = $derived(rulesOf(file));
  let required = $derived(
    data.dependencies.filter((c) =>
      rules.some((r) => r.kind === 'required' && r.target_mod_id === c.id),
    ),
  );
  let optional = $derived(
    data.dependencies.filter((c) =>
      rules.some((r) => r.kind === 'optional' && r.target_mod_id === c.id),
    ),
  );

  $effect(() => {
    const game = mod?.game_id;
    fileTags = [];
    if (
      !game ||
      (!data.files.some((f) => f.tag_ids.length) &&
        !rules.some((r) => r.target_build_tag_ids.length))
    )
      return;
    const controller = new AbortController();
    void tagsFor(managerClient(config), game, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) fileTags = result;
      })
      .catch(() => {});
    return () => controller.abort();
  });

  const dates = $derived(entityDates(data.entity.created_at, item?.updated_at));
  let sourceLinks = $derived.by(() => {
    const links: { label: string; url: string; generated?: boolean }[] = [];
    if (mod?.git_url) {
      const repo = URL.parse(mod.git_url);
      if (repo && ['https:', 'http:'].includes(repo.protocol))
        links.push({ label: 'Git', url: repo.href });
    }
    if (data.entity.source.toLowerCase() === 'steam' && data.entity.source_id) {
      const id = encodeURIComponent(data.entity.source_id);
      links.push(
        game
          ? {
              generated: true,
              label: 'Steam',
              url: 'https://store.steampowered.com/app/' + id + '/',
            }
          : {
              generated: true,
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
    clearTimeout(highlightTimer);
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
  const pins = $derived(new Map(data.packEntries.map((item) => [item.mod_id, item])));
  const availableIds = $derived(
    new Set(data.packMods.filter((card) => pins.get(card.id)?.available).map((card) => card.id)),
  );
  const chosen = $derived(new Set(selected.filter((id) => availableIds.has(id))));
  let downloadProgress = $state<{ started: number; total: number } | null>(null);
  let downloading = $state(false);
  let downloadGeneration = 0;
  let previousEntity = '';
  snapshot({
    capture: () => ({ selected: $state.snapshot(selected), activeImage, activeTab }),
    restore: (saved) => {
      previousEntity = data.kind + ':' + data.entity.id;
      selected = saved.selected.filter((id) => availableIds.has(id));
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
      selected = [...availableIds];
      activeImage = 0;
      activeTab = 'tags';
      highlightDependencies = false;
      downloadProgress = null;
      downloading = false;
      downloadGeneration++;
    }
  });
  let images = $derived(
    data.resources
      .filter((resource) => ['logo', 'screenshot', 'image'].includes(resource.type))
      .sort((a, b) => Number(b.type === 'logo') - Number(a.type === 'logo')),
  );
  let tagGroups = $derived(groupTags(data.entity.tags ?? [], t('Основные'), language()));
  let downloadAllowed = $derived(!page.data.readOnlyCrawler && data.canDownload);
  let counts = $derived(file?.relation_counts);
  let mandatoryDependencies = $derived(
    counts?.requirements ??
      new Set(
        rules
          .filter((r) => r.kind === 'required')
          .map((r) => (r.any_of_group_id ? 'group' + r.any_of_group_id : r.target_mod_id)),
      ).size,
  );
  let selectedArchiveSize = $derived(
    data.packMods
      .filter((card) => chosen.has(card.id))
      .reduce((total, card) => total + (card.sizeDirect ?? 0), 0),
  );
  let dependenciesSection = $state<HTMLDivElement>();
  let highlightDependencies = $state(false);
  let highlightTimer: ReturnType<typeof setTimeout>;
  async function goDependencies() {
    activeTab = 'dependencies';
    await tick();
    if (!dependenciesSection) return;
    dependenciesSection.focus({ preventScroll: true });
    dependenciesSection.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    clearTimeout(highlightTimer);
    highlightDependencies = true;
    highlightTimer = setTimeout(() => (highlightDependencies = false), 2600);
  }

  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
  }
  async function vote(value: -1 | 0 | 1) {
    const client = managerClient(config);
    if (mod)
      return checked(
        await client.PUT('/mods/{mod_id}/rating', {
          params: { path: { mod_id: mod.id } },
          body: { value },
        }),
      );
    if (pack)
      return checked(
        await client.PUT('/modpacks/{modpack_id}/rating', {
          params: { path: { modpack_id: pack.id } },
          body: { value },
        }),
      );
  }
  async function downloadSelected() {
    if (page.data.readOnlyCrawler || downloading || !chosen.size) return;
    downloading = true;
    const ids = [...chosen];
    const generation = ++downloadGeneration;
    downloadProgress = { started: 0, total: ids.length };
    track('modpack_download_click', {
      modpack_id: String(data.entity.id),
      selected_count: ids.length,
    });
    try {
      for (const id of ids) {
        if (generation !== downloadGeneration) return;
        const pin = pins.get(id);
        if (!pin?.available) continue;
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.src = '/mod/' + id + '/download?build=' + pin.build_id;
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

{#snippet relationRows(
  cards: CatalogCard[],
  type: RelationCategory | 'plugins',
  total = cards.length,
)}
  {#if cards.length}
    <div class="relations">
      {#each cards as card (card.id)}
        {@const links = rules.filter(
          (r) =>
            r.target_mod_id === card.id &&
            (type === 'required' || type === 'optional'
              ? r.kind === type
              : type === 'conflicts' && (r.kind === 'conflict' || r.kind === 'unstable')),
        )}
        {@const exact = links.length === 1 ? links[0].target_build_id : null}
        <a
          href={'/mod/' + card.id + (exact ? '?build=' + exact : '')}
          class:required={links.some((r) => r.kind === 'required')}
        >
          <img src={card.logo} alt="" loading="lazy" />
          <div>
            <strong>
              <AdultBadge adult={card.adult} />{card.name}
            </strong>
            {#each links as rule}<small>
                {[
                  type === 'conflicts' ? relationKind(rule.kind, t) : null,
                  labels(rule, fileTags, language(), t) || t('Все версии'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            {:else}<small>{formatSize(card.sizeDirect)}</small>{/each}
          </div>
          <Icon name="chevron" />
        </a>
      {/each}
    </div>
  {:else if total === 0}<p class="muted">{t('Нет')}</p>{/if}
  {#if total > cards.length && mod && (file || type === 'plugins')}
    <a
      class="all-plugins"
      href={type === 'plugins'
        ? '/?kind=mod&game=' + mod.game_id + '&dependencies=' + mod.id
        : relationCatalogLink(mod.game_id, file!.id, type)}
    >
      {t('Все в каталоге')}<Icon name="chevron" size={16} />
    </a>
  {/if}
{/snippet}
{#snippet authorRows()}
  {#if data.authors.length}<div class="authors">
      {#each data.authors as author (author.id)}<a href={'/user/' + author.id}>
          <ProfileIdentity
            profile={author.profile}
            manager={config.manager}
            size={39}
            name={author.profile?.username ?? t('Пользователь #{0}', author.id)}
            roleLabel={author.owner ? t('Владелец') : t('Автор')}
          />
        </a>{/each}
    </div>{:else}<p class="muted">{t('Авторы не указаны')}</p>{/if}
{/snippet}
{#snippet tagList()}
  {#each tagGroups as group (group.id)}
    <details class="tag-group" open={data.kind !== 'game' || group.id === null}>
      <summary>
        <Icon name="summary" size={14} />{group.name}<span>{group.tags.length}</span>
      </summary>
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
    <div class="title-line">
      <h1>{data.entity.name}</h1>
      {#if pack || game || data.card.adult}
        <div class="meta-line">
          {#if pack}{@render downloadCount(pack.downloads, 18)}{/if}
          {#if game}<span>
              {formatNumber(game.mods_count)}
              {plural(game.mods_count ?? 0, t('мод'), t('мода'), t('модов'))}
            </span>{/if}<AdultBadge adult={data.card.adult} />
        </div>
      {/if}
    </div>
    <div class="dates">
      {#if dates.created && (!file || !mobile.current)}<div title={dates.created.title}>
          {t('Создано')} <strong>{dates.created.text}</strong>
        </div>{/if}
      {#if dates.updated && (!file || !mobile.current)}<div title={dates.updated.title}>
          {t('Обновлено')} <strong>{dates.updated.text}</strong>
        </div>{/if}
      {#if file?.file_replaced_at}<div>
          {t('Файл заменён')} <strong>{dateLabel(file.file_replaced_at).split(' · ')[0]}</strong>
        </div>{:else if file?.published_at}<div>
          {t('Опубликован')} <strong>{dateLabel(file.published_at).split(' · ')[0]}</strong>
        </div>{/if}
    </div>
    {#if canEdit}<a
        class="action edit-link"
        href={'/' + data.kind + '/' + data.entity.id + '/edit'}
      >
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
              <Icon name="photo-prev" size={22} />
            </button>
            <button
              type="button"
              class="hero-arrow next"
              aria-label={t('Следующее изображение')}
              onclick={() => selectImage(activeImage + 1)}
            >
              <Icon name="photo-next" size={22} />
            </button>
          {/if}
        </div>
        {#if images.length > 1}<div class="strip">
            <div class="thumbnails" bind:this={thumbnails}>
              {#each images as image, index (image.id)}<button
                  class:active={index === activeImage}
                  aria-label={t('Изображение ') + (index + 1)}
                  aria-pressed={index === activeImage}
                  onclick={() => selectImage(index)}
                >
                  <img src={image.url} alt="" loading="lazy" onload={imageViewer.remember} />
                </button>{/each}
            </div>
            <small>{activeImage + 1} / {images.length}</small>
          </div>{/if}
      </div>
      {#if !pack}<div class="mobile-actions">{@render actions()}</div>{/if}
      {#if pack}<section class="panel pack-list" id="pack-contents">
          <div class="split-heading">
            <h2>{t('Состав модпака')}</h2>
            {#if !page.data.readOnlyCrawler && availableIds.size}
              <button
                onclick={() =>
                  (selected = chosen.size === availableIds.size ? [] : [...availableIds])}
              >
                {chosen.size === availableIds.size ? t('Снять выбор') : t('Выбрать все')}
              </button>
            {/if}
          </div>
          <SeparateRequirements mods={data.installSeparately} />
          {#if !page.data.readOnlyCrawler}
            <div class="pack-summary">
              <span>{t('Выбрано {0} из {1}', chosen.size, availableIds.size)}</span><strong>
                {formatSize(selectedArchiveSize)}
              </strong>
            </div>
            <button
              class="primary pack-download"
              disabled={!chosen.size || downloading}
              onclick={downloadSelected}
            >
              <Icon name="download" />{downloading
                ? t('Запрошено {0} из {1}', downloadProgress?.started, downloadProgress?.total)
                : t('Скачать выбранные ({0})', chosen.size)}
            </button>
          {/if}
          {#each data.packMods as card (card.id)}{@const pin = pins.get(card.id)}<label
              class="pack-row"
            >
              <input
                type="checkbox"
                disabled={!pin?.available || page.data.readOnlyCrawler}
                checked={chosen.has(card.id)}
                onchange={() => toggle(card.id)}
              /><img src={card.logo} alt="" /><a
                href={'/mod/' + card.id + (pin?.available ? '?build=' + pin.build_id : '')}
                title={pin?.filename ?? undefined}
              >
                <AdultBadge adult={card.adult} />{card.name}{#if pin?.version_name}
                  · {pin.version_name}{/if}
              </a><span>
                {pin?.available ? formatSize(card.sizeDirect) : t('Снят с публикации')}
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
      <section class="description-panel" aria-label={t('Описание')}>
        <TranslatedDescription
          kind={data.kind}
          id={data.entity.id}
          field={data.description ? 'description' : 'short_description'}
          source={(data.description ? data.entity.description : data.entity.short_description) ??
            ''}
          html={data.description || data.shortHtml}
        />
      </section>
    </div>
    <aside class="right-column">
      <div class="desktop-actions">{@render actions()}</div>
      {#if item}<section class="panel action-panel entity-rating">
          {@render ratingSection()}
        </section>{/if}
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
          {#if mobile.current}
            <div
              class:active={activeTab === 'dependencies'}
              class="info-section dependencies"
              class:highlight={highlightDependencies}
              bind:this={dependenciesSection}
              tabindex="-1"
              role="region"
              aria-label={t('Зависимости')}
            >
              {@render dependencies()}
              {#if !data.dependencies.length}<span class="muted">{t('Нет')}</span>{/if}
            </div>
          {/if}
          <div class:active={activeTab === 'conflicts'} class="info-section">
            <h3>{t('Конфликты')} <span>{counts?.conflicts ?? data.conflicts.length}</span></h3>
            {@render relationRows(
              data.conflicts,
              'conflicts',
              counts?.conflicts ?? data.conflicts.length,
            )}
          </div>
          <div class:active={activeTab === 'plugins'} class="info-section">
            <h3>{t('Плагины')} <span>{data.pluginsTotal}</span></h3>
            {@render relationRows(data.plugins, 'plugins', data.pluginsTotal)}
          </div>
        {/if}
        {#if sourceLinks.length}<div class:active={activeTab === 'links'} class="info-section">
            <h3>{t('Ссылки')}</h3>
            {#each sourceLinks as link (link.url)}<a
                class="action quiet source"
                href={link.url}
                data-site-link={link.generated || undefined}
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
    <VoteControl
      target={data.kind + ':' + item.id}
      currentVote={item.current_vote}
      rating={item.rating}
      count={item.votes_count}
      allowed={data.canVote}
      onVote={vote}
    >
      {#snippet summary(rating, count)}
        <div class="rating">
          <h3>{t('Рейтинг')}</h3>
          {#if count > 0}<strong>{rating}%</strong> <span>{t('положительных')}</span><small>
              {formatNumber(count)}
              {plural(count, t('оценка'), t('оценки'), t('оценок'))}
            </small>
          {:else}<small>{t('Нет оценок')}</small>{/if}
        </div>
      {/snippet}
      {#snippet after(rating, count)}
        {#if count > 0}<div class="rating-bar"><span style:width={rating + '%'}></span></div>{/if}
        {#if !session.authenticated}<a class="login-hint" href="/login">
            <Icon name="user" size={19} />
            <span><strong>{t('Войдите')}</strong>{t(', чтобы поставить оценку')}</span>
            <Icon name="chevron" size={16} />
          </a>{/if}
      {/snippet}
    </VoteControl>
  {/if}
{/snippet}
{#snippet downloadCount(downloads: Mod['downloads'], size: number)}
  {#if downloads != null}
    {@const count = formatNumber(downloads)}
    <span
      class="download-count"
      role="img"
      aria-label={t('Скачивания') + ' ' + count}
      title={pack ? t('Скачивания') : undefined}
    >
      <Icon name="download" {size} />{count}
    </span>
  {:else}
    <Icon name="download" {size} />
  {/if}
{/snippet}
{#snippet dependencies()}
  {#if required.length}<section class="group">
      <h3>{t('Обязательные зависимости')} <span>{mandatoryDependencies}</span></h3>
      {@render relationRows(required, 'required', counts?.required ?? required.length)}
    </section>{/if}
  {#if optional.length}<section class="group">
      <h3>{t('Необязательно')} <span>{counts?.optional ?? optional.length}</span></h3>
      {@render relationRows(optional, 'optional', counts?.optional ?? optional.length)}
    </section>{/if}
{/snippet}
{#snippet actions()}
  <section class="panel action-panel">
    {#if mod}
      {#if file || data.unavailable}
        <div class="version-heading">
          <h2>{t('Скачать мод')}</h2>
          {#if file}<b class="mobile-version">{t('Версия')} {file.version_name}</b>{/if}
          <button onclick={() => openFiles()}>
            {t('Все версии')}<Icon name="summary" size={14} />
          </button>
        </div>
      {/if}
      {#if data.unavailable}
        <div class="unavailable"><span class="blocked"></span>{t('Файл недоступен')}</div>
        <div class="alert" role="alert">
          <Icon name="conflict" size={20} />
          <div>
            <b>{t('Не удалось скачать файл')}</b>
            <div>{t('Выбранный билд больше недоступен.')}</div>
          </div>
        </div>
        <button class="primary" onclick={() => openFiles()}>
          <Icon name="copy" />{t('Выбрать другой файл')}
        </button>
      {:else if file}
        <div class="release-name">
          <b>
            {t('Версия')}
            {file.version_name}
          </b>{#if file.version_id === mod.builds?.[0]?.version_id}<small>
              {t('Последняя')}
            </small>{/if}
        </div>
        <BuildSelect {file} files={data.files} tags={fileTags} onchange={chooseFile} />
        {#if downloadAllowed}<a
            class="primary download"
            href={'/mod/' + mod.id + '/download?build=' + file.id}
            data-sveltekit-reload
            onclick={() => track('mod_download_click', { mod_id: String(mod!.id) })}
          >
            {@render downloadCount(mod.downloads, 21)}
            <span class="archive-label">
              {t('Скачать файл')}
              <strong class="download-size">{formatSize(file.size_direct)}</strong>
            </span>
          </a>{:else if !page.data.readOnlyCrawler}<button class="primary download" disabled>
            {@render downloadCount(mod.downloads, 21)}
            <span class="archive-label">{t('Скачивание недоступно')}</span>
          </button>{/if}
        <div class="download-sizes">
          <div>
            <small><Icon name="torrent" size={15} />{t('Через торрент')}</small>
            <strong>{formatSize(file.size_torrent)}</strong>
          </div>
          <div>
            <small><Icon name="package" size={15} />{t('После распаковки')}</small>
            <strong>{formatSize(file.size_unpacked)}</strong>
          </div>
        </div>
        {#if !mobile.current}{@render dependencies()}{:else if mandatoryDependencies}
          <div class="jump">
            <button class="dependency-shortcut" onclick={goDependencies}>
              <Icon name="link" size={16} /><span>
                {t('Обязательные зависимости')}
              </span>{mandatoryDependencies}<Icon name="summary" size={16} />
            </button>
          </div>{/if}
      {:else}<h2>{t('Версии')}</h2>
        <p class="muted">{t('Первая версия ещё не опубликована.')}</p>{/if}
    {:else if pack}<a class="primary download" href="#pack-contents">
        {t('Выбрать моды (')}{availableIds.size})<Icon name="chevron" />
      </a>
    {:else if game}<a class="primary download" href={'/?kind=mod&game=' + game.id}>
        {t('Моды игры')}<Icon name="chevron" />
      </a>{/if}
  </section>
{/snippet}

{#if showFiles && mod}
  <Files
    canViewSizes={data.canViewSizes}
    onchange={chooseFile}
    {mod}
    {config}
    {file}
    {downloadAllowed}
    close={() => (showFiles = false)}
  />
{/if}

<style>
  .version-heading,
  .release-name {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .version-heading {
    justify-content: space-between;
  }
  .version-heading h2 {
    margin: 0;
  }
  .version-heading button {
    border: 0;
    background: transparent;
    color: var(--link);
    font-size: 14px;
    padding: 4px;
  }
  .release-name {
    margin: 2px 0 0;
  }
  .release-name small {
    background: #1b342a;
    color: #89d4ac;
    padding: 2px 9px;
    border-radius: 3px;
  }
  .mobile-version {
    display: none;
  }
  .strip {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .strip small {
    padding-right: 12px;
    white-space: nowrap;
    color: var(--muted);
  }
  .thumbnails {
    flex: 1;
    min-width: 0;
  }
  .alert,
  .unavailable {
    display: flex;
    gap: 12px;
    padding: 14px;
    align-items: flex-start;
    color: #edba78;
    background: #2c241d;
    border: 1px solid #735335;
    border-radius: 4px;
  }
  .unavailable {
    color: var(--muted);
    background: var(--surface);
    border-color: var(--border);
    align-items: center;
    min-height: 56px;
  }
  .blocked {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid currentColor;
    position: relative;
  }
  .blocked:after {
    content: '';
    position: absolute;
    inset: calc(50% - 1px) -1px auto;
    height: 2px;
    background: currentColor;
    transform: rotate(-45deg);
  }
  .alert b {
    display: block;
    margin-bottom: 4px;
  }
  .alert b + div {
    color: var(--secondary);
    font-size: 14px;
  }
  .group,
  .jump {
    border-top: 1px solid var(--border);
    padding-top: 16px;
    margin-top: 6px;
  }
  .group h3 {
    font-size: 17px;
    margin: 0 0 12px;
    display: flex;
    justify-content: space-between;
  }
  .group h3 span {
    color: var(--muted);
    font-weight: 400;
  }
  .group .relations img {
    width: 38px;
    height: 38px;
    object-fit: cover;
  }
  .group .relations strong {
    font-size: 15px;
  }
  .group .relations small {
    font-size: 14px;
  }
  .group .relations a {
    padding: 5px 0;
    gap: 12px;
  }
  .jump span {
    flex: 1;
    text-align: left;
  }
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
    width: 100%;
    aspect-ratio: 16 / 9;
  }
  .hero-button {
    height: 100%;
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
  .hero-arrow.next {
    right: 9px;
  }
  :global(.pswp__button:hover:enabled) {
    background: #ffffff20;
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
  .dependencies {
    scroll-margin-top: 132px;
    transition:
      background-color 240ms ease,
      box-shadow 240ms ease;
  }
  .dependencies.highlight {
    background: #9abff412;
    box-shadow: inset 3px 0 var(--link);
    outline: none;
  }
  .dependencies.highlight .required {
    background: #9abff424;
    color: var(--link-hover);
  }
  .dependencies.highlight h3 {
    color: var(--link-hover);
  }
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
  .title-line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    column-gap: 16px;
    flex: 1;
    min-width: 0;
  }
  .entity-heading h1 {
    min-width: 0;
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
  .detail-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 35%);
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
    .right-column .details {
      border-radius: 0;
      border-top: 1px solid var(--border);
    }
    .dependencies.highlight {
      box-shadow: none;
    }
    .right-column .entity-rating {
      border-radius: 0;
      margin-top: 8px;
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
    height: 100%;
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
  .download-count {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .download .download-count {
    padding-right: 12px;
    border-right: 1px solid rgb(0 0 0 / 22%);
  }
  .archive-label {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    column-gap: 8px;
    text-align: left;
    overflow-wrap: normal;
  }
  @media (max-width: 420px) {
    .download:has(.archive-label) {
      padding: 9px 8px;
      gap: 6px;
      font-size: 13px;
    }
    .download .download-count {
      padding-right: 6px;
      gap: 4px;
      font-size: 12px;
    }
    .download .download-count :global(svg) {
      width: 17px;
    }
    .archive-label {
      column-gap: 5px;
    }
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
    justify-content: flex-start;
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
    .entity-rating {
      order: 5;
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
      margin: 0;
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
    .mobile-actions .action-panel:has(.version-heading) {
      border: 0;
      background: none;
      padding: 0;
      gap: 13px;
    }
    .mobile-version {
      display: block;
      font-size: 17px;
    }
    .version-heading button {
      margin-left: auto;
    }
    .release-name,
    .strip small,
    .hero-arrow {
      display: none;
    }
    .gallery:has(.strip) {
      border: 0;
      background: transparent;
    }
    .strip .thumbnails {
      justify-content: safe center;
      padding: 5px 0;
      gap: 0;
    }
    .strip .thumbnails button {
      height: 20px;
      width: 18px;
      border: 0;
      background: transparent;
    }
    .strip .thumbnails button:before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #666a73;
    }
    .strip .thumbnails button.active:before {
      background: var(--link);
    }
    .strip .thumbnails img {
      display: none;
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
