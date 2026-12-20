<script lang="ts">
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import type { PageData } from '../../routes/[kind=entity]/[id=integer]/edit/$types';
  import type { M, Mod, Modpack, Game, Resource } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { goto, beforeNavigate } from '$app/navigation';
  import { onMount, untrack } from 'svelte';
  import CatalogCardView from '#lib/catalog/CatalogCard.svelte';
  import CatalogPreviewOverlay from '#lib/catalog/CatalogPreviewOverlay.svelte';
  import { toHtml } from '#lib/description-codec.js';
  import { invalidateAll } from '$app/navigation';
  import RichEditor from './RichEditor.svelte';
  import EntityPicker from './EntityPicker.svelte';
  import GameTagsEditor from './GameTagsEditor.svelte';
  import Icon from './Icon.svelte';
  import { fallbackImage } from '#lib/config.ts';
  import { track } from '#lib/analytics.ts';
  let { data }: { data: PageData } = $props();
  let tab = $state('general');
  let previewMode = $state<'table' | 'grid' | null>(null);
  let mobilePreview = $state(false);
  let previewTrigger: HTMLElement | null = null;
  onMount(() => {
    const media = matchMedia('(max-width: 912px)');
    const sync = () => (mobilePreview = media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  });
  function togglePreview(mode: 'table' | 'grid', trigger: HTMLElement) {
    previewTrigger = trigger;
    previewMode = previewMode === mode ? null : mode;
  }
  function closePreview() {
    previewMode = null;
    previewTrigger?.focus({ preventScroll: true });
  }
  let name = $state(untrack(() => data.entity.name));
  let short = $state(untrack(() => data.entity.short_description ?? ''));
  let description = $state(untrack(() => data.entity.description ?? ''));
  let visibility = $state(2);
  let adult = $state(false);
  let gitUrl = $state('');
  let gameType = $state<'game' | 'app'>('game');
  let tags = $state<M['TagRead'][]>([]);
  let genres = $state<M['GenreRead'][]>([]);
  let resources = $state<Resource[]>([]);
  let deps = $state<{ id: number; name: string; optional: boolean }[]>([]);
  let conflicts = $state<{ id: number; name: string }[]>([]);
  let packMods = $state<{ id: number; name: string; auto_added: boolean }[]>([]);
  let authors = $state<{ id: number; name: string; owner: boolean }[]>([]);
  let originalKey = $state('');
  let tagsBusy = $state(false);
  let baseline = $state<ReturnType<typeof draft> | null>(null);
  let saveAtTop = $state(true);
  function observeSave(node: HTMLElement) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        saveAtTop = entry.isIntersecting;
      },
      { rootMargin: '-122px 0px 0px 0px' },
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  let allowLeave = false;
  let stage = $state('');
  let progress = $state(0);
  let message = $state('');
  let errorMessage = $state(false);
  let busy = $state(false);
  let archive = $state<File | null>(null);
  let mediaFile = $state<File | null>(null);
  let mediaUrl = $state('');
  let mediaType = $state('screenshot');
  let addMediaOpen = $state(false);
  let deleteConfirm = $state(false);
  let deleteDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (deleteConfirm && deleteDialog && !deleteDialog.open) deleteDialog.showModal();
  });
  let moderatorUser = $state<{ id: number; name: string } | null>(null);
  let moderatorSet = $state<number | null>(null);
  let moderatorOverride = $state('');
  let graphConflicts = $state<string[]>([]);
  let graphChecked = $state(false);
  let graphMessage = $state('');
  let excludedAuto = new Set<number>();
  let selectedGame = $derived(data.kind === 'game' ? data.entity.id : data.game?.id);
  let mod = $derived(data.kind === 'mod' ? (data.entity as Mod) : null);
  let pack = $derived(data.kind === 'modpack' ? (data.entity as Modpack) : null);
  let game = $derived(data.kind === 'game' ? (data.entity as Game) : null);
  let entity = $derived(mod ?? pack);
  let canManageMedia = $derived(allowed('screenshots') || Boolean(pack && allowed('title')));
  let previewCard = $derived({
    ...data.card,
    name: name.trim() || 'Без названия',
    shortDescription: short,
    shortHtml: toHtml(short, true),
    logo: resources.find((r) => r.type === 'logo')?.url ?? fallbackImage,
  });
  let link = $derived('/' + data.kind + '/' + data.entity.id);
  let client = $derived(managerClient(data.config));
  let ownerType = $derived(
    data.kind === 'game'
      ? ('games' as const)
      : data.kind === 'modpack'
        ? ('modpacks' as const)
        : ('mods' as const),
  );
  let edit = $derived(data.permissions.edit as Record<string, { value: boolean }>);
  function allowed(field: string) {
    return edit[field]?.value ?? false;
  }
  function draft() {
    return {
      name,
      short,
      description,
      visibility,
      adult,
      gitUrl,
      gameType,
      tags: tags.map((t) => t.id),
      genres: genres.map((g) => g.id),
      deps: deps.map(({ id, optional }) => ({ id, optional })),
      conflicts: conflicts.map((c) => c.id),
      packMods: packMods.map(({ id, auto_added }) => ({ id, auto_added })),
      authors: authors.map(({ id, owner }) => ({ id, owner })),
    };
  }
  let dirty = $derived(
    Boolean(baseline) && (JSON.stringify(draft()) !== JSON.stringify(baseline) || archive !== null),
  );
  let pendingMedia = $derived(mediaFile !== null || mediaUrl.trim() !== '');
  beforeNavigate((navigation) => {
    if (allowLeave || (!dirty && !busy && !tagsBusy && !pendingMedia)) return;
    if (
      navigation.type === 'leave' ||
      !confirm(
        busy || tagsBusy
          ? 'Операция ещё выполняется. Покинуть страницу?'
          : 'Есть несохранённые изменения. Покинуть страницу?',
      )
    )
      navigation.cancel();
  });
  $effect(() => {
    const key = data.kind + ':' + data.entity.id;
    if (originalKey === key) return;
    originalKey = key;
    name = data.entity.name;
    short = data.entity.short_description ?? '';
    description = data.entity.description ?? '';
    visibility = entity?.public ?? 2;
    adult = entity?.adult ?? false;
    gitUrl = mod?.git_url ?? '';
    gameType = game?.type === 'app' ? 'app' : 'game';
    tags = [...(data.entity.tags ?? [])];
    genres = [...(game?.genres ?? [])];
    resources = [...data.resources];
    const nameFor = (cards: { id: number; name: string }[], id: number) =>
      cards.find((c) => c.id === id)?.name ?? `Мод #${id}`;
    deps = (mod?.dependencies?.items ?? []).map((dep) => ({
      id: dep.mod_id,
      name: nameFor(data.dependencies, dep.mod_id),
      optional: Boolean(dep.optional),
    }));
    conflicts = (mod?.conflicts?.items ?? []).map((id) => ({
      id,
      name: nameFor(data.conflicts, id),
    }));
    packMods = data.packEntries.map((entry) => ({
      id: entry.mod_id,
      name: nameFor(data.packMods, entry.mod_id),
      auto_added: entry.auto_added,
    }));
    authors = Object.entries(data.entity.authors ?? {}).map(([id, author]) => ({
      id: Number(id),
      name: data.authors.find((a) => a.id === Number(id))?.username ?? `Пользователь #${id}`,
      owner: Boolean(author.owner),
    }));
    baseline = untrack(draft);
  });
  async function run(action: () => Promise<void>, success: string) {
    if (busy || tagsBusy) return;
    busy = true;
    message = '';
    errorMessage = false;
    try {
      await action();
      message = success;
    } catch (cause) {
      message = cause instanceof Error ? cause.message : 'Не удалось сохранить';
      errorMessage = true;
      // A sequence of independent writes can fail after earlier writes succeeded.
      // Refresh server state without replacing the unsaved draft before a retry.
      await invalidateAll().catch(() => {});
    } finally {
      busy = false;
      stage = '';
    }
  }
  async function save() {
    if (!dirty || busy || tagsBusy || !baseline) return;
    const original = baseline;
    if (!name.trim() || short.length > 256 || description.length > 10000) {
      message = 'Проверьте название и длину описания';
      errorMessage = true;
      return;
    }
    await run(async () => {
      const id = data.entity.id;
      const fields = {
        ...(allowed('title') && name !== original.name && name.trim() !== data.entity.name
          ? { name: name.trim() }
          : {}),
        ...(allowed('description') &&
        description !== original.description &&
        description !== (data.entity.description ?? '')
          ? { description }
          : {}),
        ...(allowed('short_description') &&
        short !== original.short &&
        short !== (data.entity.short_description ?? '')
          ? { short_description: short }
          : {}),
      };
      const stateFields = {
        ...(allowed('title') &&
        entity &&
        visibility !== original.visibility &&
        visibility !== entity.public
          ? { public: visibility }
          : {}),
        ...(allowed('title') && entity && adult !== original.adult && adult !== entity.adult
          ? { adult }
          : {}),
      };
      const modFields = {
        ...fields,
        ...stateFields,
        ...(allowed('title') && mod && gitUrl !== original.gitUrl && gitUrl !== (mod.git_url ?? '')
          ? { git_url: gitUrl || null }
          : {}),
      };
      const packFields = { ...fields, ...stateFields };
      const gameFields = {
        ...fields,
        ...(allowed('title') && game && gameType !== original.gameType && gameType !== game.type
          ? { type: gameType }
          : {}),
      };
      if (mod && Object.keys(modFields).length)
        checked(
          await client.PATCH('/mods/{mod_id}', {
            params: { path: { mod_id: id } },
            body: modFields,
          }),
        );
      if (pack && Object.keys(packFields).length)
        checked(
          await client.PATCH('/modpacks/{modpack_id}', {
            params: { path: { modpack_id: id } },
            body: packFields,
          }),
        );
      if (game && Object.keys(gameFields).length)
        checked(
          await client.PATCH('/games/{game_id}', {
            params: { path: { game_id: id } },
            body: gameFields,
          }),
        );
      if (mod && allowed('tags')) {
        const old = data.entity.tags ?? [];
        for (const tag of old.filter(
          (t) => original.tags.includes(t.id) && !tags.some((v) => v.id === t.id),
        ))
          checked(
            await client.DELETE('/mods/{mod_id}/tags/{tag_id}', {
              params: { path: { mod_id: id, tag_id: tag.id } },
            }),
          );
        for (const tag of tags.filter(
          (t) => !original.tags.includes(t.id) && !old.some((v) => v.id === t.id),
        ))
          checked(
            await client.POST('/mods/{mod_id}/tags/{tag_id}', {
              params: { path: { mod_id: id, tag_id: tag.id } },
            }),
          );
      }
      if (pack && allowed('title')) {
        const old = data.entity.tags ?? [];
        for (const tag of old.filter(
          (t) => original.tags.includes(t.id) && !tags.some((v) => v.id === t.id),
        ))
          checked(
            await client.DELETE('/modpacks/{modpack_id}/tags/{tag_id}', {
              params: { path: { modpack_id: id, tag_id: tag.id } },
            }),
          );
        for (const tag of tags.filter(
          (t) => !original.tags.includes(t.id) && !old.some((v) => v.id === t.id),
        ))
          checked(
            await client.POST('/modpacks/{modpack_id}/tags/{tag_id}', {
              params: { path: { modpack_id: id, tag_id: tag.id } },
            }),
          );
        if (
          JSON.stringify(draft().packMods) !== JSON.stringify(original.packMods) &&
          (packMods.length !== data.packEntries.length ||
            packMods.some(
              (item, index) =>
                item.id !== data.packEntries[index]?.mod_id ||
                item.auto_added !== data.packEntries[index]?.auto_added,
            ))
        )
          checked(
            await client.PUT('/modpacks/{modpack_id}/mods', {
              params: { path: { modpack_id: id } },
              body: {
                items: packMods.map((item) => ({ mod_id: item.id, auto_added: item.auto_added })),
              },
            }),
          );
      }
      if (mod && allowed('dependencies')) {
        for (const old of mod.dependencies?.items ?? [])
          if (
            original.deps.some((dep) => dep.id === old.mod_id) &&
            !deps.some((dep) => dep.id === old.mod_id)
          )
            checked(
              await client.DELETE('/mods/{mod_id}/dependencies/{dependency_mod_id}', {
                params: { path: { mod_id: id, dependency_mod_id: old.mod_id } },
              }),
            );
        for (const dep of deps)
          if (
            !original.deps.some((old) => old.id === dep.id && old.optional === dep.optional) &&
            !mod.dependencies?.items.some(
              (old) => old.mod_id === dep.id && Boolean(old.optional) === dep.optional,
            )
          )
            checked(
              await client.PUT('/mods/{mod_id}/dependencies/{dependency_mod_id}', {
                params: { path: { mod_id: id, dependency_mod_id: dep.id } },
                body: { optional: dep.optional },
              }),
            );
        for (const old of mod.conflicts?.items ?? [])
          if (original.conflicts.includes(old) && !conflicts.some((conf) => conf.id === old))
            checked(
              await client.DELETE('/mods/{mod_id}/conflicts/{conflict_mod_id}', {
                params: { path: { mod_id: id, conflict_mod_id: old } },
              }),
            );
        for (const conf of conflicts)
          if (!original.conflicts.includes(conf.id) && !mod.conflicts?.items.includes(conf.id))
            checked(
              await client.PUT('/mods/{mod_id}/conflicts/{conflict_mod_id}', {
                params: { path: { mod_id: id, conflict_mod_id: conf.id } },
              }),
            );
      }
      if (game && allowed('genres')) {
        for (const genre of game.genres ?? [])
          if (original.genres.includes(genre.id) && !genres.some((v) => v.id === genre.id))
            checked(
              await client.DELETE('/games/{game_id}/genres/{genre_id}', {
                params: { path: { game_id: id, genre_id: genre.id } },
              }),
            );
        for (const genre of genres)
          if (!original.genres.includes(genre.id) && !game.genres?.some((v) => v.id === genre.id))
            checked(
              await client.POST('/games/{game_id}/genres/{genre_id}', {
                params: { path: { game_id: id, genre_id: genre.id } },
              }),
            );
      }
      if (allowed('authors')) {
        const previous = data.entity.authors ?? {};
        for (const a of authors.filter(
          (a) =>
            !original.authors.some((old) => old.id === a.id && old.owner === a.owner) &&
            previous[String(a.id)]?.owner !== a.owner,
        )) {
          if (mod)
            checked(
              await client.PUT('/mods/{mod_id}/authors/{author_id}', {
                params: { path: { mod_id: id, author_id: a.id } },
                body: { owner: a.owner },
              }),
            );
          if (pack)
            checked(
              await client.PUT('/modpacks/{modpack_id}/authors/{author_id}', {
                params: { path: { modpack_id: id, author_id: a.id } },
                body: { owner: a.owner },
              }),
            );
          if (game)
            checked(
              await client.PUT('/games/{game_id}/authors/{author_id}', {
                params: { path: { game_id: id, author_id: a.id } },
                body: { owner: a.owner },
              }),
            );
        }
        for (const key of Object.keys(previous))
          if (
            original.authors.some((a) => a.id === Number(key)) &&
            !authors.some((a) => a.id === Number(key))
          ) {
            const author_id = Number(key);
            if (mod)
              checked(
                await client.DELETE('/mods/{mod_id}/authors/{author_id}', {
                  params: { path: { mod_id: id, author_id } },
                }),
              );
            if (pack)
              checked(
                await client.DELETE('/modpacks/{modpack_id}/authors/{author_id}', {
                  params: { path: { modpack_id: id, author_id } },
                }),
              );
            if (game)
              checked(
                await client.DELETE('/games/{game_id}/authors/{author_id}', {
                  params: { path: { game_id: id, author_id } },
                }),
              );
          }
      }
      if (archive && mod && allowed('new_version')) {
        await uploadFile(
          data.config,
          { kind: 'mod_archive', owner_type: 'mod', owner_id: id, mode: 'replace', format: 'zip' },
          archive,
          (s, p) => {
            stage = s;
            progress = p;
          },
        );
        archive = null;
      }
      track('content_updated', { entity_kind: data.kind, entity_id: String(id) });
      await invalidateAll();
      // Rebase the form against the server's normalized values and any independent edits.
      originalKey = '';
      baseline = draft();
    }, 'Изменения сохранены');
  }
  async function refreshResources() {
    const items: Resource[] = [];
    for (let page = 0; ; page++) {
      const result = checked(
        await client.GET('/resources', {
          params: {
            query: { owner_type: ownerType, owner_id: data.entity.id, page_size: 50, page },
          },
        }),
      );
      if (!result) break;
      items.push(...result.items.filter((r): r is Resource => typeof r !== 'string'));
      if (!result.pagination.has_next) break;
    }
    resources = items.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  }
  async function addMedia() {
    await run(async () => {
      let id: number | null | undefined;
      const sortOrder = Math.max(-1, ...resources.map((r) => r.sort_order)) + 1;
      if (mediaFile) {
        const upload = await uploadFile(
          data.config,
          {
            kind: 'resource_image',
            owner_type: 'resource',
            mode: 'create',
            resource_owner_type: ownerType,
            resource_owner_id: data.entity.id,
            resource_type: 'screenshot',
            resource_sort_order: sortOrder,
          },
          mediaFile,
          (s, p) => {
            stage = s;
            progress = p;
          },
        );
        id = upload.resource_id;
      } else if (mediaUrl.trim()) {
        const resource = checked(
          await client.POST('/resources', {
            body: {
              owner_type: ownerType,
              owner_id: data.entity.id,
              type: 'screenshot',
              url: mediaUrl.trim(),
              sort_order: sortOrder,
            },
          }),
        );
        id = resource?.id;
      } else throw new Error('Укажите URL или выберите файл');
      mediaUrl = '';
      mediaFile = null;
      addMediaOpen = false;
      await refreshResources();
      if (mediaType === 'logo') {
        if (!id) throw new Error('Изображение добавлено. Выберите его обложкой в списке.');
        await promoteCover(id);
      }
      await invalidateAll();
    }, 'Изображение добавлено');
  }
  async function promoteCover(id: number) {
    const old = resources.filter((r) => r.type === 'logo' && r.id !== id);
    // Promotion first keeps an existing cover on a partially failed operation.
    checked(
      await client.PATCH('/resources/{resource_id}', {
        params: { path: { resource_id: id } },
        body: { type: 'logo' },
      }),
    );
    try {
      for (const item of old)
        checked(
          await client.PATCH('/resources/{resource_id}', {
            params: { path: { resource_id: item.id } },
            body: { type: 'screenshot' },
          }),
        );
    } finally {
      await refreshResources();
    }
  }
  async function setCover(id: number) {
    await run(async () => {
      await promoteCover(id);
      await invalidateAll();
    }, 'Обложка обновлена');
  }
  async function removeMedia(id: number) {
    if (!confirm('Удалить изображение?')) return;
    await run(async () => {
      checked(
        await client.DELETE('/resources/{resource_id}', { params: { path: { resource_id: id } } }),
      );
      await refreshResources();
      await invalidateAll();
    }, 'Изображение удалено');
  }
  async function moveMedia(index: number, change: number) {
    await run(async () => {
      const copy = [...resources];
      const other = index + change;
      if (other < 0 || other >= copy.length) return;
      [copy[index], copy[other]] = [copy[other], copy[index]];
      for (const [sort_order, item] of copy.entries())
        if (item.sort_order !== sort_order)
          checked(
            await client.PATCH('/resources/{resource_id}', {
              params: { path: { resource_id: item.id } },
              body: { sort_order },
            }),
          );
      await refreshResources();
      await invalidateAll();
    }, 'Порядок изображений обновлён');
  }
  async function remove() {
    await run(async () => {
      const id = data.entity.id;
      if (mod) checked(await client.DELETE('/mods/{mod_id}', { params: { path: { mod_id: id } } }));
      if (pack)
        checked(
          await client.DELETE('/modpacks/{modpack_id}', { params: { path: { modpack_id: id } } }),
        );
      if (game)
        checked(await client.DELETE('/games/{game_id}', { params: { path: { game_id: id } } }));
      allowLeave = true;
      await goto('/');
    }, 'Удалено');
  }
  function movePack(index: number, delta: number) {
    const copy = [...packMods];
    const next = index + delta;
    if (next < 0 || next >= copy.length) return;
    [copy[index], copy[next]] = [copy[next], copy[index]];
    packMods = copy;
  }
  async function checkPack() {
    if (!pack || !allowed('title')) return;
    graphChecked = false;
    graphMessage = '';
    await run(async () => {
      const ids = packMods.filter((item) => !item.auto_added).map((item) => item.id);
      const missing = ids.length
        ? checked(
            await client.GET('/mods/build/dependencies/missing', {
              params: { query: { mods_ids: ids } },
            }),
          )
        : null;
      const needed = missing?.nodes.filter((node) => !node.selected) ?? [];
      const nextPackMods = [
        ...packMods.filter((item) => !item.auto_added),
        ...needed
          .filter((node) => !ids.includes(node.mod_id) && !excludedAuto.has(node.mod_id))
          .map((node) => ({ id: node.mod_id, name: node.mod_name, auto_added: true })),
      ];
      const results = nextPackMods.length
        ? checked(
            await client.GET('/mods/build/conflicts', {
              params: { query: { mods_ids: nextPackMods.map((item) => item.id) } },
            }),
          )
        : null;
      packMods = nextPackMods;
      const names = new Map(results?.nodes.map((node) => [node.mod_id, node.mod_name]) ?? []);
      graphConflicts =
        results?.edges.map(
          (edge) =>
            (names.get(edge.source_mod_id) ?? edge.source_mod_id) +
            ' ↔ ' +
            (names.get(edge.target_mod_id) ?? edge.target_mod_id),
        ) ?? [];
      graphChecked = true;
      graphMessage = graphConflicts.length
        ? 'Проверка завершена. Обнаружены конфликты.'
        : 'Зависимости проверены, конфликтов нет.';
    }, '');
  }
  async function setModerator() {
    if (!moderatorUser) return;
    const user_id = moderatorUser.id;
    await run(async () => {
      checked(
        await client.PUT('/games/{game_id}/mod-moderators/{user_id}', {
          params: { path: { game_id: data.entity.id, user_id } },
          body: { rights_set_id: moderatorSet, permissions_override: moderatorOverride || null },
        }),
      );
      moderatorUser = null;
      moderatorSet = null;
      moderatorOverride = '';
      await invalidateAll();
    }, 'Права модератора обновлены');
  }
  async function removeModerator(user_id: number) {
    await run(async () => {
      checked(
        await client.DELETE('/games/{game_id}/mod-moderators/{user_id}', {
          params: { path: { game_id: data.entity.id, user_id } },
        }),
      );
      await invalidateAll();
    }, 'Модератор удалён');
  }
</script>

{#snippet previewActions()}
  <a href={game ? '/?kind=mod&game=' + game.id : link} class="primary">
    {game ? 'К каталогу игры' : 'Подробнее'}
    <Icon name="chevron" />
  </a>{#if game}<a href={link}>Об игре <Icon name="chevron" /></a>{/if}
{/snippet}
<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && previewMode && !mobilePreview) closePreview();
  }}
  onpointerdown={(e) => {
    if (
      previewMode &&
      !mobilePreview &&
      e.target instanceof Element &&
      !e.target.closest('.catalog-row-preview, .catalog-grid-preview')
    )
      previewMode = null;
  }}
/>
<main class="content-width">
  <div class="breadcrumbs">
    <a href="/">Каталог</a><span>›</span><a href={link}>{data.entity.name}</a><span>
      ›
    </span>Редактирование
  </div>
  <div class="split-heading editor-heading">
    <div>
      <h1>
        {data.kind === 'game'
          ? 'Редактор игры'
          : data.kind === 'modpack'
            ? 'Редактор модпака'
            : 'Редактор мода'}
      </h1>
    </div>
    <div class="editor-buttons" use:observeSave>
      <a class="cancel-button" href={link}>Отмена</a><button
        class="primary"
        disabled={busy || !dirty || tagsBusy}
        onclick={save}
      >
        <Icon name="check" />{busy ? 'Сохранение…' : 'Сохранить'}
      </button>
    </div>
  </div>
  {#if message}<div class="operation-notice notice" class:error={errorMessage}>
      <span role={errorMessage ? 'alert' : 'status'}>{message}</span><button
        aria-label="Закрыть уведомление"
        onclick={() => (message = '')}
      >
        <Icon name="close" />
      </button>
    </div>{/if}
  {#if stage}<div class="notice">{stage}<progress max="100" value={progress}></progress></div>{/if}
  <div class="editor-layout entity-editor-layout">
    <nav class="menu-group editor-nav" aria-label="Разделы редактора">
      {#each [['general', 'Основное', 'edit'], ['card', 'Карточка', 'grid'], ['parameters', 'Параметры', 'filter'], ['media', 'Медиа', 'archive'], ...(game && allowed('tags') ? [['tags', 'Теги игры', 'table']] : [])] as [key, label, icon]}
        <button
          type="button"
          class:active={tab === key}
          aria-current={tab === key ? 'page' : undefined}
          aria-label={key === 'card' ? 'Карточка каталога' : label}
          disabled={busy || tagsBusy}
          onclick={() => {
            tab = key;
            previewMode = null;
          }}
        >
          <Icon name={icon} />{label}
        </button>
      {/each}
      <div class="editor-secondary">
        <a href={link}><Icon name="link" />Открыть страницу</a>
        {#if data.permissions.delete.value}<button
            class="danger"
            onclick={() => (deleteConfirm = true)}
          >
            Удалить
          </button>{/if}
      </div>
    </nav>
    <fieldset class="editor-main" disabled={busy}>
      {#if tab === 'general'}<section class="panel stack">
          <label class="form-field">
            <span>Название</span><input
              bind:value={name}
              maxlength="128"
              disabled={!allowed('title') || busy}
            />
          </label><RichEditor
            bind:value={description}
            html={data.description}
            label="Полное описание"
            limit={10000}
            disabled={!allowed('description') || busy}
          />
        </section>
        {#if mod && allowed('dependencies')}<section class="panel stack">
            <h2>Зависимости</h2>
            {#each deps as dep (dep.id)}<div class="relation">
                <a href={'/mod/' + dep.id}>{dep.name}</a><label class="check">
                  <input type="checkbox" bind:checked={dep.optional} />Необязательная
                </label><button
                  aria-label="Удалить зависимость"
                  onclick={() => (deps = deps.filter((d) => d.id !== dep.id))}
                >
                  ×
                </button>
              </div>{/each}<EntityPicker
              config={data.config}
              kind="mod"
              gameId={selectedGame}
              placeholder="Добавить зависимость"
              onselect={(v) => {
                if (v.id !== mod?.id && !deps.some((d) => d.id === v.id))
                  deps = [...deps, { ...v, optional: false }];
              }}
            />
            <h2>Конфликты</h2>
            {#each conflicts as conf (conf.id)}<div class="relation">
                <a href={'/mod/' + conf.id}>{conf.name}</a><button
                  onclick={() => (conflicts = conflicts.filter((c) => c.id !== conf.id))}
                >
                  ×
                </button>
              </div>{/each}<EntityPicker
              config={data.config}
              kind="mod"
              gameId={selectedGame}
              placeholder="Добавить конфликт"
              onselect={(v) => {
                if (v.id !== mod?.id && !conflicts.some((d) => d.id === v.id))
                  conflicts = [...conflicts, v];
              }}
            />
          </section>{/if}
      {:else if tab === 'card'}<section class="panel stack catalog-preview-panel">
          <h2>Карточка в каталоге</h2>
          <div class="stack">
            <h3>Таблица</h3>
            <div class="catalog-row-preview">
              <CatalogCardView
                card={previewCard}
                mode="table"
                href={link}
                expanded={previewMode === 'table'}
                onopen={(trigger) => togglePreview('table', trigger)}
              />
              {#if previewMode === 'table' && !mobilePreview}<CatalogPreviewOverlay
                  card={previewCard}
                  mode="table"
                  onClose={closePreview}
                >
                  {#snippet actions()}{@render previewActions()}{/snippet}
                </CatalogPreviewOverlay>{/if}
            </div>
          </div>
          <div class="catalog-preview-split">
            <div class="stack">
              <h3>Карточка</h3>
              <div class="catalog-grid-preview">
                <CatalogCardView
                  card={previewCard}
                  href={link}
                  expanded={previewMode === 'grid'}
                  onopen={(trigger) => togglePreview('grid', trigger)}
                />{#if previewMode === 'grid' && !mobilePreview}<CatalogPreviewOverlay
                    card={previewCard}
                    onClose={closePreview}
                  >
                    {#snippet actions()}{@render previewActions()}{/snippet}
                  </CatalogPreviewOverlay>{/if}
              </div>
            </div>
            <RichEditor
              bind:value={short}
              html={data.shortHtml}
              label="Краткое описание"
              limit={256}
              disabled={!allowed('short_description') || busy}
            />
          </div>
        </section>
      {:else if tab === 'parameters'}
        <section class="panel stack">
          {#if entity}<label class="form-field">
              <span>Видимость</span><select bind:value={visibility} disabled={!allowed('title')}>
                <option value={0}>Доступен всем</option><option value={1}>По ссылке</option><option
                  value={2}
                >
                  Приватный
                </option>
              </select>
            </label><label class="check">
              <input type="checkbox" bind:checked={adult} disabled={!allowed('title')} />Контент 18+
            </label>{/if}
          {#if game}<label class="form-field">
              <span>Тип</span><select bind:value={gameType} disabled={!allowed('title')}>
                <option value="game">Игра</option><option value="app">Приложение</option>
              </select>
            </label>
            <h3>Жанры</h3>
            <div class="chips">
              {#each genres as genre}<button
                  class="tag"
                  onclick={() => (genres = genres.filter((v) => v.id !== genre.id))}
                  disabled={!allowed('genres')}
                >
                  {genre.name} ×
                </button>{/each}
            </div>
            {#if allowed('genres')}<EntityPicker
                config={data.config}
                kind="genre"
                placeholder="Добавить жанр"
                onselect={(v) => {
                  if (!genres.some((g) => g.id === v.id)) genres = [...genres, v];
                }}
              />{/if}{/if}
        </section>
        {#if mod && allowed('new_version')}<section class="panel stack">
            <h2>Новая версия</h2>
            <FilePicker
              label="Архив ZIP"
              accept=".zip,application/zip"
              bind:file={archive}
              disabled={busy}
            />
          </section>{/if}

        {#if pack && allowed('title')}<section class="panel stack">
            <h2>Состав модпака</h2>
            {#each packMods as item, index (item.id)}<div class="relation">
                <a href={'/mod/' + item.id}>
                  {item.name}{#if item.auto_added}
                    <small class="muted">Автоматически</small>{/if}
                </a><button
                  onclick={() => movePack(index, -1)}
                  aria-label="Выше"
                  disabled={index === 0}
                >
                  ↑
                </button><button
                  onclick={() => movePack(index, 1)}
                  aria-label="Ниже"
                  disabled={index === packMods.length - 1}
                >
                  ↓
                </button><button
                  onclick={() => {
                    excludedAuto.add(item.id);
                    packMods = packMods.filter((v) => v.id !== item.id);
                    void checkPack();
                  }}
                  aria-label="Удалить"
                >
                  ×
                </button>
              </div>{/each}<EntityPicker
              config={data.config}
              kind="mod"
              gameId={selectedGame}
              placeholder="Добавить мод"
              onselect={(v) => {
                excludedAuto.delete(v.id);
                if (!packMods.some((d) => d.id === v.id)) {
                  packMods = [...packMods, { ...v, auto_added: false }];
                  void checkPack();
                }
              }}
            /><button onclick={checkPack} disabled={busy}>
              Проверить зависимости и конфликты
            </button>{#if graphChecked}<p
                role="status"
                class:error-text={graphConflicts.length > 0}
                class="muted"
              >
                {graphMessage}
              </p>{/if}{#each graphConflicts as conflict}<p class="notice error">
                {conflict}
              </p>{/each}
          </section>{/if}
        {#if allowed('authors')}<section class="panel stack">
            <h2>Авторы</h2>
            {#each authors as author (author.id)}<div class="relation">
                <a href={'/user/' + author.id}>{author.name}</a><label class="check">
                  <input type="checkbox" bind:checked={author.owner} />Владелец
                </label><button
                  onclick={() => (authors = authors.filter((v) => v.id !== author.id))}
                >
                  ×
                </button>
              </div>{/each}<EntityPicker
              config={data.config}
              kind="profile"
              placeholder="Найти пользователя"
              onselect={(v) => {
                if (!authors.some((a) => a.id === v.id))
                  authors = [...authors, { ...v, owner: false }];
              }}
            />
          </section>{/if}
        {#if game && allowed('authors')}<section class="panel stack">
            <h2>Модераторы модов игры</h2>
            {#each data.moderators as moderator (moderator.user_id)}<div class="relation">
                <a href={'/user/' + moderator.user_id}>
                  Пользователь #{moderator.user_id} · {data.rightsSets.find(
                    (set) => set.id === moderator.rights_set_id,
                  )?.name ?? moderator.rights_set_id}
                </a><button
                  onclick={() => {
                    moderatorUser = { id: moderator.user_id, name: '#' + moderator.user_id };
                    moderatorSet = moderator.rights_set_id;
                    moderatorOverride = moderator.permissions_override ?? '';
                  }}
                >
                  Изменить
                </button><button onclick={() => removeModerator(moderator.user_id)} disabled={busy}>
                  ×
                </button>
              </div>{/each}{#if moderatorUser}<p>
                {moderatorUser.name} <button onclick={() => (moderatorUser = null)}>×</button>
              </p>{:else}<EntityPicker
                config={data.config}
                kind="profile"
                placeholder="Выбрать модератора"
                onselect={(v) => (moderatorUser = v)}
              />{/if}<label class="form-field">
              <span>Набор прав</span><select bind:value={moderatorSet}>
                <option value={null}>По умолчанию</option>{#each data.rightsSets as set}<option
                    value={set.id}
                  >
                    {set.name}
                  </option>{/each}
              </select>
            </label><label class="form-field">
              <span>Индивидуальные права</span><textarea rows="3" bind:value={moderatorOverride}
              ></textarea>
            </label><button onclick={setModerator} disabled={!moderatorUser || busy}>
              Сохранить модератора
            </button>
          </section>{/if}
      {:else if tab === 'media'}
        <section class="panel stack">
          <h2>Медиа</h2>
          {#if resources.find((r) => r.type === 'logo')}<div class="logo-preview">
              <span>Логотип</span><img
                src={resources.find((r) => r.type === 'logo')?.url}
                alt="Логотип"
              />
            </div>{/if}
          {#each resources as resource, index (resource.id)}<div class="media-row">
              <img src={resource.url} alt="" />
              <div>
                <strong>
                  {resource.type === 'logo'
                    ? 'Обложка'
                    : resource.type === 'screenshot'
                      ? 'Скриншот'
                      : resource.type}
                </strong>
              </div>
              {#if canManageMedia}{#if resource.type !== 'logo'}<button
                    class="make-cover"
                    type="button"
                    disabled={busy}
                    onclick={() => setCover(resource.id)}
                  >
                    Сделать обложкой
                  </button>{/if}<button
                  disabled={busy || index === 0}
                  onclick={() => moveMedia(index, -1)}
                  aria-label="Выше"
                >
                  ↑
                </button><button
                  disabled={busy || index === resources.length - 1}
                  onclick={() => moveMedia(index, 1)}
                  aria-label="Ниже"
                >
                  ↓
                </button><button
                  disabled={busy}
                  onclick={() => removeMedia(resource.id)}
                  aria-label="Удалить"
                >
                  ×
                </button>{/if}
            </div>{/each}
          {#if canManageMedia}
            <button
              class="secondary"
              onclick={() => {
                addMediaOpen = !addMediaOpen;
                if (!addMediaOpen) {
                  mediaFile = null;
                  mediaUrl = '';
                }
              }}
            >
              <Icon name={addMediaOpen ? 'close' : 'plus'} />{addMediaOpen
                ? 'Отмена'
                : 'Добавить изображение'}
            </button>
            {#if addMediaOpen}<select bind:value={mediaType} aria-label="Тип изображения">
                <option value="logo">Обложка</option><option value="screenshot">Скриншот</option>
              </select><input
                type="url"
                placeholder="URL изображения"
                aria-label="URL изображения"
                bind:value={mediaUrl}
                disabled={Boolean(mediaFile)}
              /><FilePicker
                label="Файл изображения"
                accept="image/*"
                bind:file={mediaFile}
                disabled={busy || Boolean(mediaUrl.trim())}
              /><button
                type="button"
                class="primary"
                disabled={busy ||
                  (!mediaFile && !mediaUrl.trim()) ||
                  Boolean(mediaFile && mediaUrl.trim())}
                onclick={addMedia}
              >
                <Icon name="plus" />Добавить изображение
              </button>{/if}{/if}
        </section>
      {/if}
      {#if tab === 'parameters'}
        {#if !game && selectedGame}<section class="panel stack">
            <h2>Теги</h2>
            <div class="chips">
              {#each tags as tag (tag.id)}<button
                  class="tag"
                  disabled={!(allowed('tags') || (pack && allowed('title')))}
                  onclick={() => (tags = tags.filter((v) => v.id !== tag.id))}
                >
                  {tag.name} ×
                </button>{/each}
            </div>
            {#if allowed('tags') || (pack && allowed('title'))}<EntityPicker
                config={data.config}
                kind="tag"
                gameId={selectedGame}
                placeholder="Выбрать тег"
                onselect={(v) => {
                  if (!tags.some((t) => t.id === v.id))
                    tags = [...tags, { ...v, game_id: selectedGame! }];
                }}
              />{/if}
          </section>{/if}
        {#if mod}<section class="panel stack">
            <h2>Ссылки</h2>
            <label class="form-field">
              <span>Git</span><input
                type="url"
                bind:value={gitUrl}
                disabled={!allowed('title')}
                placeholder="https://github.com/"
              />
            </label>
          </section>{/if}
      {/if}
      {#if game && allowed('tags')}<div hidden={tab !== 'tags'}>
          <GameTagsEditor
            config={data.config}
            gameId={game.id}
            initialTags={game.tags ?? []}
            initialGroups={data.groups}
            bind:busy={tagsBusy}
          />
        </div>{/if}
    </fieldset>
    <div class="editor-secondary-mobile">
      <a href={link}>
        <Icon name="link" />Открыть страницу
      </a>{#if data.permissions.delete.value}<button
          class="danger"
          disabled={busy}
          onclick={() => (deleteConfirm = true)}
        >
          Удалить
        </button>{/if}
    </div>
  </div>
  {#if dirty && !saveAtTop}<div class="editor-bottom">
      <span class="muted">Не сохранено</span><button
        class="primary"
        disabled={busy || !dirty || tagsBusy}
        onclick={save}
        aria-label="Сохранить изменения"
      >
        {busy ? 'Сохранение…' : 'Сохранить'}
      </button>
    </div>{/if}
</main>
{#if previewMode && mobilePreview}<CatalogPreviewOverlay
    card={previewCard}
    mobile
    onClose={closePreview}
  >
    {#snippet actions()}{@render previewActions()}{/snippet}
  </CatalogPreviewOverlay>{/if}
{#if deleteConfirm}<dialog
    class="modal"
    bind:this={deleteDialog}
    aria-label="Подтверждение удаления"
    oncancel={() => (deleteConfirm = false)}
    onclick={(event) => {
      if (event.target === event.currentTarget && !busy) deleteConfirm = false;
    }}
  >
    <div class="panel stack">
      <h2>Удалить {data.entity.name}?</h2>
      <p>Подтвердите удаление.</p>
      <div class="editor-buttons">
        <button onclick={() => (deleteConfirm = false)}>Отмена</button><button
          class="danger"
          disabled={busy}
          onclick={remove}
        >
          Удалить
        </button>
      </div>
    </div>
  </dialog>{/if}

<style>
  .cancel-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 10px 24px;
    background: var(--control);
    border-radius: 4px;
    font-weight: 700;
  }
  .logo-preview {
    position: relative;
    background: var(--background);
    border-radius: 4px;
    overflow: hidden;
  }
  .logo-preview img {
    width: 100%;
    display: block;
    max-height: 210px;
    object-fit: contain;
  }
  .logo-preview span {
    position: absolute;
    top: 8px;
    left: 8px;
    background: #283b2f;
    color: var(--success);
    padding: 4px 10px;
    border-radius: 4px;
    font-size: 12px;
  }
  @media (min-width: 1081px) {
    .editor-main > .panel {
      background: transparent;
      border: 0;
      padding: 16px 0;
    }
    .editor-main :global(.editor-box:not(.short)) {
      min-height: 360px;
    }
    .editor-layout > .menu-group {
      padding: 16px 10px;
    }
    .split-heading h1 {
      margin-bottom: 5px;
    }
    .editor-buttons button {
      min-width: 145px;
    }
  }
  .editor-bottom {
    display: none;
  }
  .editor-heading {
    position: sticky;
    top: 54px;
    z-index: 12;
    background: var(--background);
    padding: 10px 0;
    border-bottom: 1px solid var(--border);
  }
  @media (max-width: 912px) {
    .editor-heading {
      top: 101px;
    }
  }
  .editor-buttons {
    display: flex;
    gap: 13px;
    align-items: center;
  }
  .editor-layout {
    margin-top: 16px;
  }
  .editor-main .panel {
    min-width: 0;
  }
  .notice {
    margin: 8px 0;
  }
  .operation-notice {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 45;
    width: min(410px, calc(100% - 32px));
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    box-shadow: 0 6px 26px #0008;
  }
  .operation-notice > button {
    padding: 4px;
    flex: none;
  }
  @media (max-width: 744px) {
    .operation-notice {
      bottom: 76px;
    }
  }
  .notice progress {
    display: block;
    width: 100%;
    margin-top: 8px;
    accent-color: var(--success);
  }
  .media-row,
  .relation {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .media-row img {
    width: 62px;
    height: 40px;
    object-fit: contain;
    background: var(--background);
    border-radius: 4px;
  }
  .media-row div,
  .relation a {
    flex: 1;
    min-width: 0;
  }
  .media-row button,
  .relation button {
    padding: 2px 6px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .danger {
    color: var(--danger);
  }
  .modal {
    border: 0;
    background: transparent;
    color: inherit;
    width: min(440px, 94%);
    padding: 0;
  }
  .modal::backdrop {
    background: #0009;
  }
  .modal .panel {
    max-width: 440px;
  }
  @media (max-width: 744px) {
    .editor-layout > .menu-group {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
    }
    .editor-layout > .menu-group > :is(button, a) {
      padding: 7px;
      font-size: 13px;
      overflow-wrap: normal;
    }
    .editor-heading {
      position: static;
    }
    .editor-bottom {
      position: fixed;
      inset: auto 8px 8px;
      z-index: 12;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      background: var(--surface);
      padding: 8px;
      border: 1px solid var(--border);
      border-radius: 4px;
      margin-top: 12px;
    }
    .editor-buttons {
      gap: 8px;
      flex-wrap: wrap;
    }
    .media-row,
    .relation {
      flex-wrap: wrap;
    }
  }
  .entity-editor-layout {
    grid-template-columns: minmax(155px, 220px) minmax(0, 1fr);
    gap: 24px;
  }
  .editor-main {
    border: 0;
    padding: 0;
    margin: 0;
    min-inline-size: 0;
  }
  .editor-secondary {
    display: grid;
    gap: 6px;
    border-top: 1px solid var(--line);
    margin-top: 8px;
    padding-top: 8px;
  }
  .editor-secondary .danger {
    justify-content: flex-start;
  }
  .catalog-row-preview {
    position: relative;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--card);
  }
  .catalog-grid-preview {
    position: relative;
    width: 210px;
    max-width: 100%;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .catalog-preview-split {
    display: grid;
    grid-template-columns: 210px minmax(0, 1fr);
    align-items: start;
    gap: 24px;
  }
  .catalog-preview-panel {
    gap: 24px;
  }
  .media-row {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr) auto auto auto auto;
    gap: 8px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--border);
  }
  .media-row > img {
    grid-column: 1;
    grid-row: 1;
  }
  .media-row > div {
    grid-column: 2;
    grid-row: 1;
  }
  .media-row .make-cover {
    grid-column: 3;
    grid-row: 1;
  }
  .media-row > button:nth-last-child(3) {
    grid-column: 4;
    grid-row: 1;
  }
  .media-row > button:nth-last-child(2) {
    grid-column: 5;
    grid-row: 1;
  }
  .media-row > button:last-child {
    grid-column: 6;
    grid-row: 1;
  }
  .media-row button {
    min-width: 28px;
    min-height: 30px;
  }
  @media (max-width: 744px) {
    .media-row {
      grid-template-columns: 58px minmax(0, 1fr) repeat(3, auto);
    }
    .media-row .make-cover {
      grid-column: 2/-1;
      grid-row: 2;
      justify-self: start;
      padding: 6px 10px;
    }
    .media-row > button:nth-last-child(3) {
      grid-column: 3;
    }
    .media-row > button:nth-last-child(2) {
      grid-column: 4;
    }
    .media-row > button:last-child {
      grid-column: 5;
    }
  }
  @media (max-width: 420px) {
    .media-row {
      grid-template-columns: 58px minmax(0, 1fr) repeat(3, 30px);
    }
    .media-row > img {
      grid-column: 1;
      grid-row: 1;
    }
    .media-row > div {
      grid-column: 2/-1;
      grid-row: 1;
    }
    .media-row > button:nth-last-child(3) {
      grid-column: 3;
      grid-row: 2;
    }
    .media-row > button:nth-last-child(2) {
      grid-column: 4;
      grid-row: 2;
    }
    .media-row > button:last-child {
      grid-column: 5;
      grid-row: 2;
    }
    .media-row .make-cover {
      grid-column: 1/3;
      grid-row: 2;
      font-size: 12px;
    }
  }
  .editor-main [hidden] {
    display: none;
  }
  .editor-secondary-mobile {
    display: none;
  }
  @media (max-width: 1080px) {
    .editor-secondary-mobile {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 12px;
      border-top: 1px solid var(--line);
    }
    .editor-secondary {
      display: none !important;
    }
  }
  @media (max-width: 1080px) {
    .entity-editor-layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .editor-nav {
      align-items: center;
    }
    .editor-secondary {
      display: flex;
      border: 0;
      margin: 0;
      padding: 0;
    }
  }
  @media (max-width: 744px) {
    .entity-editor-layout {
      gap: 12px;
    }
    .editor-layout > .editor-nav {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
      padding-bottom: 5px;
    }
    .editor-nav > button {
      white-space: normal;
      flex: none;
    }
    .editor-secondary {
      flex: none;
    }
    .catalog-preview-split {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .catalog-grid-preview {
      width: min(230px, 100%);
    }
    .editor-buttons button {
      min-width: 0;
    }
    .editor-heading {
      gap: 8px;
    }
    .editor-heading h1 {
      font-size: 22px;
    }
  }
</style>
