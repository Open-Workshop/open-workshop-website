<script lang="ts">
  import type { loadEntity } from '#lib/server/entity.server.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import type { Session, Mod, Modpack, Game, CatalogCard } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { formatNumber, formatSize, dateLabel, plural } from '#lib/format.ts';
  import Icon from './Icon.svelte';
  import { track } from '#lib/analytics.ts';
  import { snapshot } from '$app/navigation';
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
  let galleryOpen = $state(false);
  let galleryDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (galleryOpen && galleryDialog && !galleryDialog.open) galleryDialog.showModal();
  });
  function galleryKey(event: KeyboardEvent) {
    if (event.key === 'Tab' && images.length < 2) {
      event.preventDefault();
      return;
    }
    if (images.length < 2) return;
    if (event.key === 'ArrowLeft') activeImage = (activeImage + images.length - 1) % images.length;
    if (event.key === 'ArrowRight') activeImage = (activeImage + 1) % images.length;
  }
  let activeTab = $state('tags');
  let selected = $state<number[]>([]);
  let selectedVote = $state<number | null>(null);
  let newRating = $state<number | null>(null);
  let newCount = $state<number | null>(null);
  let rating = $derived(newRating ?? item?.rating ?? 0);
  let count = $derived(newCount ?? item?.votes_count ?? 0);
  let message = $state('');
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
      previousEntity = key;
      selected = data.packMods.map((card) => card.id);
      activeImage = 0;
      activeTab = 'tags';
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
  let tags = $derived(data.entity.tags ?? []);
  let downloadAllowed = $derived(data.canDownload);
  function toggle(id: number) {
    selected = selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id];
  }
  async function vote(value: -1 | 1) {
    if (!data.canVote || voting || !item) return;
    voting = true;
    message = '';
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
      selectedVote = body.value;
      if (response && 'rating' in response) newRating = Number(response.rating);
      if (response && 'votes_count' in response) newCount = Number(response.votes_count);
    } catch (cause) {
      message = cause instanceof Error ? cause.message : 'Ошибка сохранения';
    } finally {
      voting = false;
    }
  }
  function downloadSelected() {
    track('modpack_download_click', {
      modpack_id: String(data.entity.id),
      selected_count: selected.length,
    });
    selected.forEach((id, index) =>
      setTimeout(() => {
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.src = '/mod/' + id + '/download';
        frame.tabIndex = -1;
        document.body.append(frame);
        setTimeout(() => frame.remove(), config.modpackDownloadFrameTtlMs);
      }, index * config.modpackDownloadIntervalMs),
    );
  }
</script>

{#snippet relationRows(cards: CatalogCard[], type: string)}
  {#if cards.length}
    <div class="relations">
      {#each cards as card (card.id)}
        <a href={'/mod/' + card.id}>
          <img src={card.logo} alt="" loading="lazy" />
          <div>
            <strong>
              {card.name}
            </strong>{#if type === 'dependencies' && mod?.dependencies?.items.find((dep) => dep.mod_id === card.id)?.optional}<small>
                Необязательная зависимость
              </small>{:else}<small>{formatSize(card.sizeDirect)}</small>{/if}
          </div>
          <Icon name="chevron" />
        </a>
      {/each}
    </div>
  {:else}<p class="muted">Нет</p>{/if}
{/snippet}
{#snippet authorRows()}
  {#if data.authors.length}<div class="authors">
      {#each data.authors as author (author.id)}<a href={'/user/' + author.id}>
          <img src={author.avatar_url} alt="" />
          <div>
            <strong>{author.username}</strong><small>
              {data.entity.authors?.[String(author.id)]?.owner ? 'Владелец' : 'Автор'}
            </small>
          </div>
        </a>{/each}
    </div>{:else}<p class="muted">Авторы не указаны</p>{/if}
{/snippet}
{#snippet tagList()}
  <div class="chips">
    {#each tags as tag (tag.id)}<a
        class="tag"
        href={'/?kind=' +
          (data.kind === 'game' ? 'mod' : data.kind) +
          '&game=' +
          tag.game_id +
          '&tags=' +
          tag.id}
      >
        {tag.name}
      </a>{:else}<span class="muted">Тегов нет</span>{/each}
  </div>
{/snippet}
<main class="content-width entity-page">
  <div class="breadcrumbs">
    <a href="/">Каталог</a><Icon name="chevron" size={13} />{#if data.game}<a
        href={'/?kind=mod&game=' + data.game.id}
      >
        {data.game.name}
      </a><Icon name="chevron" size={13} />{/if}<span>{data.entity.name}</span>
  </div>
  <div class="entity-heading">
    <div>
      <h1>{data.entity.name}</h1>
      <div class="meta-line">
        {#if item}<span title="Скачивания">
            <Icon name="download" />{formatNumber(item.downloads)}
          </span>{/if}
        {#if mod}<span title="Прямое скачивание">
            <Icon name="archive" />{formatSize(mod.size_direct)}
          </span><span title="Торрент-дистрибуция">
            <Icon name="torrent" />{formatSize(mod.size_torrent)}
          </span><span title="Распакованный размер">
            <Icon name="package" />{formatSize(mod.size_unpacked)}
          </span>{/if}
        {#if game}<span>{formatNumber(game.mods_count)} модов</span>{/if}{#if item?.adult}<span
            class="tag"
          >
            18+
          </span>{/if}
      </div>
    </div>
    <div class="dates">
      {#if data.entity.created_at}<div>
          Создано <strong>{dateLabel(data.entity.created_at)}</strong>
        </div>{/if}
      {#if item && (mod?.file_updated_at ?? item.updated_at)}<div>
          Обновлено <strong>{dateLabel(mod?.file_updated_at ?? item.updated_at)}</strong>
        </div>{/if}
    </div>
    {#if canEdit}<a class="edit-link" href={'/' + data.kind + '/' + data.entity.id + '/edit'}>
        <Icon name="edit" />Редактировать
      </a>{/if}
  </div>
  <div class="detail-grid">
    <div class="main-content">
      <div class="gallery">
        <button
          class="hero-button"
          onclick={() => (galleryOpen = true)}
          aria-label="Увеличить изображение"
        >
          <img
            class="hero"
            src={images[activeImage]?.url ?? data.card.logo}
            alt={data.entity.name}
          />
        </button>
        {#if images.length > 1}<div class="thumbnails">
            {#each images as image, index (image.id)}<button
                class:active={index === activeImage}
                aria-label={'Изображение ' + (index + 1)}
                onclick={() => (activeImage = index)}
              >
                <img src={image.url} alt="" loading="lazy" />
              </button>{/each}
          </div>{/if}
      </div>
      <div class="mobile-actions">{@render actions()}</div>
      {#if pack}<section class="panel pack-list">
          <div class="split-heading">
            <h2>Состав модпака</h2>
            <button
              onclick={() =>
                (selected =
                  selected.length === data.packMods.length
                    ? []
                    : data.packMods.map((card) => card.id))}
            >
              {selected.length === data.packMods.length ? 'Снять выбор' : 'Выбрать все'}
            </button>
          </div>
          {#each data.packMods as card (card.id)}<label class="pack-row">
              <input
                type="checkbox"
                checked={selected.includes(card.id)}
                onchange={() => toggle(card.id)}
              /><img src={card.logo} alt="" /><a href={'/mod/' + card.id}>{card.name}</a><span>
                {formatSize(card.sizeDirect)}
              </span>
            </label>{/each}
          <button
            class="primary pack-download"
            disabled={!selected.length}
            onclick={downloadSelected}
          >
            <Icon name="download" />Скачать выбранные ({selected.length})
          </button>
        </section>{/if}
      <section class="description-panel">
        <h2>Описание</h2>
        <div class="description">
          {@html data.description || data.shortHtml || '<p>Описание отсутствует.</p>'}
        </div>
      </section>
    </div>
    <aside class="right-column">
      <div class="desktop-actions">{@render actions()}</div>
      <section class="panel details">
        <div class="mobile-tabs" role="navigation" aria-label="Информация">
          {#each [['tags', 'Теги'], ['authors', 'Авторы'], ...(mod ? [['dependencies', 'Зависимости'], ['conflicts', 'Конфликты'], ['plugins', 'Плагины']] : []), ...(sourceLinks.length ? [['links', 'Ссылки']] : [])] as [key, label]}<button
              class:active={activeTab === key}
              aria-pressed={activeTab === key}
              onclick={() => (activeTab = key)}
            >
              {label}
            </button>{/each}
        </div>
        <div class:active={activeTab === 'tags'} class="info-section">
          <h3>Теги</h3>
          {@render tagList()}
        </div>
        <div class:active={activeTab === 'authors'} class="info-section">
          <h3>Авторы</h3>
          {@render authorRows()}
        </div>
        {#if mod}
          <div class:active={activeTab === 'dependencies'} class="info-section">
            <h3>Зависимости <span>{data.dependencies.length}</span></h3>
            {@render relationRows(data.dependencies, 'dependencies')}
          </div>
          <div class:active={activeTab === 'conflicts'} class="info-section">
            <h3>Конфликты <span>{data.conflicts.length}</span></h3>
            {@render relationRows(data.conflicts, 'conflicts')}
          </div>
          <div class:active={activeTab === 'plugins'} class="info-section">
            <h3>Плагины <span>{data.pluginsTotal}</span></h3>
            {@render relationRows(
              data.plugins,
              'plugins',
            )}{#if data.pluginsTotal > data.plugins.length}<a
                href={'/?kind=mod&game=' + mod.game_id + '&dependencies=' + mod.id}
              >
                Все плагины
              </a>{/if}
          </div>
        {/if}
        {#if sourceLinks.length}<div class:active={activeTab === 'links'} class="info-section">
            <h3>Ссылки</h3>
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
{#if galleryOpen}<dialog
    class="gallery-overlay"
    bind:this={galleryDialog}
    aria-label="Просмотр изображения"
    oncancel={() => (galleryOpen = false)}
    onkeydown={galleryKey}
    onclick={(e) => {
      if (e.target === e.currentTarget) galleryOpen = false;
    }}
  >
    <section class="gallery-dialog" aria-label="Просмотр изображения">
      <button class="gallery-close" aria-label="Закрыть" onclick={() => (galleryOpen = false)}>
        <Icon name="close" />
      </button><img
        src={images[activeImage]?.url ?? data.card.logo}
        alt={data.entity.name}
      />{#if images.length > 1}<div class="gallery-navigation">
          <button onclick={() => (activeImage = (activeImage + images.length - 1) % images.length)}>
            ←
          </button><span>{activeImage + 1} / {images.length}</span><button
            onclick={() => (activeImage = (activeImage + 1) % images.length)}
          >
            →
          </button>
        </div>{/if}
    </section>
  </dialog>{/if}
{#snippet actions()}
  <section class="panel action-panel">
    {#if mod}
      <h2>Скачать мод</h2>
      <div class="archive-size">
        <small>Размер архива</small><strong>{formatSize(mod.size_direct)}</strong>
      </div>
      {#if downloadAllowed}<a
          class="primary download"
          href={'/mod/' + mod.id + '/download'}
          data-sveltekit-reload
          onclick={() => track('mod_download_click', { mod_id: String(mod!.id) })}
        >
          <Icon name="download" size={21} /><span>Скачать архив</span>
        </a>{:else}<button class="primary download" disabled>
          <Icon name="download" />Скачивание недоступно
        </button>{/if}
    {:else if pack}<button
        class="primary download"
        disabled={selected.length === 0}
        onclick={downloadSelected}
      >
        <Icon name="download" />Скачать выбранные ({selected.length})
      </button>
    {:else if game}<a class="primary download" href={'/?kind=mod&game=' + game.id}>
        Моды игры<Icon name="chevron" />
      </a>{/if}
    {#if item}
      <div class="rating">
        <div>
          <h3>Рейтинг</h3>
          {#if count > 0}<strong>{rating}%</strong> <span>положительных</span><small>
              {formatNumber(count)}
              {plural(count, 'оценка', 'оценки', 'оценок')}
            </small>
          {:else}<small>Нет оценок</small>{/if}
        </div>
        <div class="vote-buttons">
          <button
            class:active={selectedVote === 1}
            aria-pressed={selectedVote === 1}
            title="Нравится"
            aria-label="Нравится"
            disabled={!data.canVote || voting}
            onclick={() => vote(1)}
          >
            <Icon name="up" />
          </button><button
            class:active={selectedVote === -1}
            aria-pressed={selectedVote === -1}
            title="Не нравится"
            aria-label="Не нравится"
            disabled={!data.canVote || voting}
            onclick={() => vote(-1)}
          >
            <Icon name="down" />
          </button>
        </div>
      </div>
      {#if count > 0}<div class="rating-bar"><span style:width={rating + '%'}></span></div>{/if}
      {#if !session.authenticated}<a class="login-hint" href="/login">
          Войдите, чтобы поставить оценку
        </a>{/if}
    {/if}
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
  }
  .gallery-overlay {
    position: fixed;
    inset: 0;
    border: 0;
    background: transparent;
    color: inherit;
    max-width: none;
    max-height: none;
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    padding: 8px;
  }
  .gallery-overlay::backdrop {
    background: #000d;
  }
  .gallery-dialog {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 12px;
    width: calc(95vw / 1.2);
    max-width: 100%;
    max-height: calc(92dvh / 1.2);
  }
  .gallery-dialog img {
    max-height: calc(80dvh / 1.2);
    width: 100%;
    max-width: 100%;
    object-fit: contain;
  }
  .gallery-close {
    position: absolute;
    right: 5px;
    top: 5px;
    background: var(--card);
  }
  .gallery-navigation {
    display: flex;
    align-items: center;
    gap: 12px;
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
  .archive-size {
    display: grid;
    gap: 3px;
  }
  .archive-size small {
    color: var(--muted);
    font-size: 12px;
  }
  .archive-size strong {
    font-size: 26px;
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
    color: var(--muted);
    font-size: 13px;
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
  .authors img {
    width: 39px;
    height: 39px;
    border-radius: 4px;
    object-fit: cover;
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
    color: var(--focus);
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
  }
  .pack-row span {
    color: var(--muted);
    font-size: 13px;
  }
  @media (max-width: 912px) {
    .main-content,
    .right-column {
      display: contents;
    }
    .gallery {
      order: 1;
    }
    .mobile-actions {
      order: 2;
    }
    .details {
      order: 3;
    }
    .pack-list {
      order: 3;
    }
    .details {
      order: 4;
    }
    .description-panel {
      order: 5;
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
