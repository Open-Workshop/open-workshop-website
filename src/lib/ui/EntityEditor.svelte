<script lang="ts">
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import MediaGallery from '#lib/ui/MediaGallery.svelte';
  import type { PageData } from '../../routes/[kind=entity]/[id=integer]/edit/$types';
  import type { M, Mod, Modpack, Game, Resource } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { goto, beforeNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, untrack } from 'svelte';
  import CatalogCardView from '#lib/catalog/CatalogCard.svelte';
  import CatalogPreviewOverlay from '#lib/catalog/CatalogPreviewOverlay.svelte';
  import { toHtml } from '#lib/description-codec.js';
  import { invalidateAll } from '$app/navigation';
  import RichEditor from './RichEditor.svelte';
  import EntityPicker from './EntityPicker.svelte';
  import GameTagsEditor from './GameTagsEditor.svelte';
  import Icon from './Icon.svelte';
  import { formatSize, dateLabel, plural } from '#lib/format.ts';
  import { fallbackImage, fallbackAvatar } from '#lib/config.ts';
  import { track } from '#lib/analytics.ts';
  let { data }: { data: PageData } = $props();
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
  let visibility = $state(
    untrack(() => (data.kind === 'game' ? 2 : (data.entity as Mod | Modpack).public)),
  );
  let adult = $state(false);
  let gitUrl = $state('');
  let gameType = $state<'game' | 'app'>('game');
  let tags = $state<M['TagRead'][]>([]);
  let genres = $state<M['GenreRead'][]>([]);
  let resources = $state<Resource[]>(untrack(() => [...data.resources]));
  type Related = { id: number; name: string; logo?: string };
  let deps = $state<(Related & { optional: boolean })[]>([]);
  let conflicts = $state<Related[]>([]);
  let packMods = $state<(Related & { auto_added: boolean })[]>([]);
  let authors = $state<(Related & { owner: boolean })[]>([]);
  let originalKey = $state('');
  let editorRevision = $state(0);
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
  $effect(() => {
    if (!message || errorMessage) return;
    const timeout = setTimeout(() => (message = ''), 4500);
    return () => clearTimeout(timeout);
  });
  let busy = $state(false);
  let archive = $state<File | null>(null);
  let mediaFile = $state<File | null>(null);
  let mediaUrl = $state('');
  let mediaType = $state('screenshot');
  let addMediaOpen = $state(false);
  function openMediaDialog(node: HTMLDialogElement) {
    node.showModal();
    return { destroy: () => node.close() };
  }
  function closeMediaDialog() {
    if (busy) return;
    addMediaOpen = false;
    mediaType = 'screenshot';
    mediaFile = null;
    mediaUrl = '';
    message = '';
  }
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
    visibility: entity ? visibility : null,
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
  let tabs = $derived([
    ['general', 'Основное', 'edit'],
    ['card', 'Карточка', 'grid'],
    ['parameters', 'Параметры', 'filter'],
    ...(mod && allowed('new_version') ? [['version', 'Версия', 'archive']] : []),
    ...(pack && allowed('title') ? [['composition', 'Состав', 'table']] : []),
    ...(allowed('authors') ? [['access', 'Доступ', 'user']] : []),
    ...(game && allowed('tags') ? [['tags', 'Теги игры', 'table']] : []),
  ]);
  let requestedTab = $derived((page.shallow?.url ?? page.url).searchParams.get('tab'));
  let tab = $derived(tabs.some(([key]) => key === requestedTab) ? requestedTab! : 'general');
  async function switchTab(key: string) {
    if (busy || tagsBusy || key === tab) return;
    if (!errorMessage) message = '';
    previewMode = null;
    const url = new URL((page.shallow?.url ?? page.url).href);
    if (key === 'general') url.searchParams.delete('tab');
    else url.searchParams.set('tab', key);
    await goto(url, { shallow: true, state: page.state });
  }
  $effect(() => {
    tab;
    previewMode = null;
    untrack(() => {
      if (!errorMessage) message = '';
    });
  });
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
    if (navigation.shallow && navigation.to?.url.pathname === page.url.pathname) {
      if (busy || tagsBusy || addMediaOpen) navigation.cancel();
      return;
    }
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
    const related = (cards: Related[], id: number): Related => {
      const card = cards.find((candidate) => candidate.id === id);
      return { id, name: card?.name ?? `Мод #${id}`, logo: card?.logo };
    };
    deps = (mod?.dependencies?.items ?? []).map((dep) => ({
      ...related(data.dependencies, dep.mod_id),
      optional: Boolean(dep.optional),
    }));
    conflicts = (mod?.conflicts?.items ?? []).map((id) => ({
      ...related(data.conflicts, id),
    }));
    packMods = data.packEntries.map((entry) => ({
      ...related(data.packMods, entry.mod_id),
      auto_added: entry.auto_added,
    }));
    authors = Object.entries(data.entity.authors ?? {}).map(([id, author]) => ({
      id: Number(id),
      name: data.authors.find((a) => a.id === Number(id))?.username ?? `Пользователь #${id}`,
      logo: data.authors.find((a) => a.id === Number(id))?.avatar_url,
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
    const destination = mediaType;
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
      mediaType = 'screenshot';
      await refreshResources();
      if (destination === 'logo') {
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
  async function moveMedia(id: number, targetId: number) {
    await run(async () => {
      const copy = resources.filter((item) => item.type !== 'logo');
      const from = copy.findIndex((item) => item.id === id);
      const to = copy.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0 || from === to) return;
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      try {
        for (const [sort_order, item] of copy.entries())
          if (item.sort_order !== sort_order)
            checked(
              await client.PATCH('/resources/{resource_id}', {
                params: { path: { resource_id: item.id } },
                body: { sort_order },
              }),
            );
      } finally {
        await refreshResources();
      }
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
    if (busy) return;
    const copy = [...packMods];
    const next = index + delta;
    if (next < 0 || next >= copy.length) return;
    [copy[index], copy[next]] = [copy[next], copy[index]];
    packMods = copy;
  }
  async function checkPack() {
    if (!pack || !allowed('title') || busy) return;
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
      const needed =
        missing?.nodes.filter((node) => !node.selected && !ids.includes(node.mod_id)) ?? [];
      const requiredIds = new Set(needed.map((node) => node.mod_id));
      const nextPackMods = packMods.filter(
        (item) => !item.auto_added || (requiredIds.has(item.id) && !excludedAuto.has(item.id)),
      );
      const retained = new Set(nextPackMods.map((item) => item.id));
      const addedIds: number[] = [];
      for (const node of needed) {
        if (!retained.has(node.mod_id) && !excludedAuto.has(node.mod_id)) {
          nextPackMods.push({ id: node.mod_id, name: node.mod_name, auto_added: true });
          retained.add(node.mod_id);
          addedIds.push(node.mod_id);
        }
      }
      const results = nextPackMods.length
        ? checked(
            await client.GET('/mods/build/conflicts', {
              params: { query: { mods_ids: nextPackMods.map((item) => item.id) } },
            }),
          )
        : null;
      for (let offset = 0; offset < addedIds.length; offset += 50) {
        const response = await client
          .GET('/mods', {
            params: {
              query: {
                ids: addedIds.slice(offset, offset + 50),
                page_size: 50,
                include: ['resources'],
              },
            },
          })
          .catch(() => null);
        for (const card of response?.data?.items ?? []) {
          const item = nextPackMods.find((candidate) => candidate.id === card.id);
          if (item) item.logo = card.resources?.find((resource) => resource.type === 'logo')?.url;
        }
      }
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
      const excluded = needed.filter((node) => excludedAuto.has(node.mod_id));
      graphMessage = graphConflicts.length
        ? 'Проверка завершена. Обнаружены конфликты.'
        : 'Зависимости проверены, конфликтов нет.';
      if (addedIds.length)
        graphMessage +=
          ' Добавлено: ' +
          addedIds.length +
          ' ' +
          plural(addedIds.length, 'мод', 'мода', 'модов') +
          '.';
      if (excluded.length)
        graphMessage +=
          ' Не включены зависимости: ' + excluded.map((node) => node.mod_name).join(', ') + '.';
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
    if (!confirm('Удалить модератора игры?')) return;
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

{#snippet relatedImage(logo: string | undefined, avatar = false)}
  <img
    class="relation-image"
    class:avatar
    src={logo || (avatar ? fallbackAvatar : fallbackImage)}
    alt=""
    loading="lazy"
    onerror={(event) => {
      const fallback = avatar ? fallbackAvatar : fallbackImage;
      if (event.currentTarget.getAttribute('src') !== fallback)
        event.currentTarget.setAttribute('src', fallback);
    }}
  />
{/snippet}

{#snippet previewActions()}
  <a
    href={game ? '/?kind=mod&game=' + game.id : link}
    class="primary"
    target="_blank"
    rel="noopener"
  >
    {game ? 'К каталогу игры' : 'Подробнее'}
    <Icon name="chevron" />
  </a>{#if game}<a href={link} target="_blank" rel="noopener">
      Об игре <Icon name="chevron" />
    </a>{/if}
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
  <div class="breadcrumbs editor-breadcrumbs">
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
      {#if entity}<label class="editor-visibility">
          <span>Видимость</span><select
            aria-label="Видимость"
            bind:value={visibility}
            disabled={!allowed('title') || busy}
          >
            <option value={0}>Публичный</option><option value={1}>По ссылке</option><option
              value={2}
            >
              Приватный
            </option>
          </select>
        </label>{/if}
      {#if dirty}<button
          type="button"
          class="cancel-button"
          title="Отменить несохранённые изменения"
          disabled={busy || tagsBusy}
          onclick={() => {
            if (!confirm('Отменить несохранённые изменения?')) return;
            archive = null;
            excludedAuto = new Set();
            graphChecked = false;
            graphConflicts = [];
            graphMessage = '';
            originalKey = '';
            editorRevision++;
            message = '';
          }}
        >
          Отменить
        </button>{/if}{#if dirty || tab !== 'tags'}<button
          class="primary"
          disabled={busy || !dirty || tagsBusy}
          onclick={save}
        >
          <Icon name="check" />{busy && dirty ? 'Сохранение…' : 'Сохранить'}
        </button>{/if}
    </div>
  </div>
  {#if message && !addMediaOpen}<div class="operation-notice notice" class:error={errorMessage}>
      <span role={errorMessage ? 'alert' : 'status'}>{message}</span><button
        aria-label="Закрыть уведомление"
        onclick={() => (message = '')}
      >
        <Icon name="close" />
      </button>
    </div>{/if}
  {#if stage && !addMediaOpen}<div class="notice">
      {stage}<progress max="100" value={progress}></progress>
    </div>{/if}
  <div class="editor-layout entity-editor-layout">
    <nav class="menu-group editor-nav" aria-label="Разделы редактора">
      {#each tabs as [key, label, icon]}
        <button
          type="button"
          class:active={tab === key}
          aria-current={tab === key ? 'page' : undefined}
          aria-label={key === 'card' ? 'Карточка каталога' : label}
          disabled={busy || tagsBusy}
          onclick={() => switchTab(key)}
        >
          <Icon name={icon} />{label}
        </button>
      {/each}
      {#if data.permissions.delete.value}<div class="editor-secondary">
          <button class="danger" onclick={() => (deleteConfirm = true)}> Удалить </button>
        </div>{/if}
    </nav>
    {#key editorRevision}<fieldset class="editor-main" disabled={busy}>
        {#if tab === 'general'}<div class="general-editor">
            <section class="panel stack general-fields">
              <div class="mobile-media-link">
                <button
                  type="button"
                  onclick={() =>
                    document
                      .getElementById('editor-media')
                      ?.scrollIntoView({ block: 'start', behavior: 'instant' })}
                >
                  <Icon name="image" size={16} />Медиа ({resources.length})
                </button>
              </div>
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
            <section class="panel stack media-panel" id="editor-media">
              <div class="media-heading">
                <div>
                  <h2>Медиа</h2>
                  <p class="muted">
                    {#if canManageMedia}Изменения применяются сразу.{/if}
                  </p>
                </div>
                {#if canManageMedia}<button
                    type="button"
                    class="primary"
                    disabled={busy}
                    onclick={() => {
                      message = '';
                      addMediaOpen = true;
                      mediaType = 'screenshot';
                    }}
                  >
                    <Icon name="plus" />Добавить изображение
                  </button>{/if}
              </div>
              <MediaGallery
                {resources}
                compact
                editable={canManageMedia}
                {busy}
                onCover={setCover}
                onRemove={removeMedia}
                onMove={moveMedia}
              />
            </section>
            {#if mod && allowed('dependencies')}<section class="panel stack general-relations">
                <h2>Зависимости</h2>
                <EntityPicker
                  config={data.config}
                  kind="mod"
                  gameId={selectedGame}
                  placeholder="Добавить зависимость"
                  onselect={(v) => {
                    if (v.id !== mod?.id && !deps.some((d) => d.id === v.id))
                      deps = [...deps, { ...v, optional: false }];
                  }}
                />
                {#each deps as dep (dep.id)}<div class="relation">
                    <a href={'/mod/' + dep.id}>
                      {@render relatedImage(dep.logo)}<span>{dep.name}</span>
                    </a><label class="check">
                      <input type="checkbox" bind:checked={dep.optional} />Необязательная
                    </label><button
                      aria-label="Удалить зависимость"
                      onclick={() => (deps = deps.filter((d) => d.id !== dep.id))}
                    >
                      ×
                    </button>
                  </div>{/each}
                <h2>Конфликты</h2>
                <EntityPicker
                  config={data.config}
                  kind="mod"
                  gameId={selectedGame}
                  placeholder="Добавить конфликт"
                  onselect={(v) => {
                    if (v.id !== mod?.id && !conflicts.some((d) => d.id === v.id))
                      conflicts = [...conflicts, v];
                  }}
                />
                {#each conflicts as conf (conf.id)}<div class="relation">
                    <a href={'/mod/' + conf.id}>
                      {@render relatedImage(conf.logo)}<span>{conf.name}</span>
                    </a><button
                      onclick={() => (conflicts = conflicts.filter((c) => c.id !== conf.id))}
                    >
                      ×
                    </button>
                  </div>{/each}
              </section>{/if}
          </div>
        {:else if tab === 'card'}<section class="panel stack catalog-preview-panel">
            <h2>Карточка в каталоге</h2>
            <div class="stack">
              <h3>Таблица</h3>
              <div class="catalog-row-preview">
                <CatalogCardView
                  card={previewCard}
                  mode="table"
                  href={link}
                  openInNewTab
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
              <div class="stack card-preview-sample">
                <h3>Карточка</h3>
                <div class="catalog-grid-preview">
                  <CatalogCardView
                    card={previewCard}
                    href={link}
                    openInNewTab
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
              <div class="short-editor">
                <RichEditor
                  bind:value={short}
                  html={data.shortHtml}
                  label="Краткое описание"
                  limit={256}
                  disabled={!allowed('short_description') || busy}
                />
              </div>
            </div>
          </section>
        {:else if tab === 'parameters'}
          <section class="panel stack">
            {#if entity}<label class="check">
                <input type="checkbox" bind:checked={adult} disabled={!allowed('title')} />Контент
                18+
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
        {:else if tab === 'version'}
          {#if mod && allowed('new_version')}<section class="panel stack">
              <h2>Файлы мода</h2>
              <p class="muted">
                Текущий архив: {formatSize(mod.size_direct)} · Обновлён {dateLabel(
                  mod.file_updated_at ?? mod.updated_at,
                ).split(' · ')[0]}
              </p>
              <h3>Загрузить новую версию</h3>
              <FilePicker
                label="Архив ZIP"
                accept=".zip,application/zip"
                bind:file={archive}
                disabled={busy}
              />
            </section>{/if}
        {:else if tab === 'composition'}
          {#if pack && allowed('title')}<section class="panel stack">
              <h2>Состав модпака <span class="muted">({packMods.length})</span></h2>
              <EntityPicker
                config={data.config}
                kind="mod"
                gameId={selectedGame}
                placeholder="Добавить мод"
                onselect={(v) => {
                  if (busy) return;
                  excludedAuto.delete(v.id);
                  if (!packMods.some((d) => d.id === v.id)) {
                    packMods = [...packMods, { ...v, auto_added: false }];
                    void checkPack();
                  }
                }}
              />
              <button onclick={checkPack} disabled={busy}>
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
              {#each packMods as item, index (item.id)}<div class="relation">
                  <a href={'/mod/' + item.id}>
                    {@render relatedImage(item.logo)}
                    <span>
                      {item.name}{#if item.auto_added}<small class="muted">
                          Автоматически
                        </small>{/if}
                    </span>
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
                      if (busy) return;
                      excludedAuto.add(item.id);
                      packMods = packMods.filter((v) => v.id !== item.id);
                      void checkPack();
                    }}
                    aria-label="Удалить"
                  >
                    ×
                  </button>
                </div>{/each}
            </section>{/if}
        {:else if tab === 'access'}
          {#if allowed('authors')}<section class="panel stack">
              <h2>Авторы</h2>
              <p class="muted">Изменения списка авторов вступят в силу после сохранения.</p>
              <EntityPicker
                config={data.config}
                kind="profile"
                placeholder="Найти пользователя"
                onselect={(v) => {
                  if (!authors.some((a) => a.id === v.id))
                    authors = [...authors, { ...v, owner: false }];
                }}
              />
              {#each authors as author (author.id)}<div class="relation">
                  <a href={'/user/' + author.id}>
                    {@render relatedImage(author.logo, true)}<span>{author.name}</span>
                  </a><label class="check">
                    <input type="checkbox" bind:checked={author.owner} />Владелец
                  </label><button
                    onclick={() => (authors = authors.filter((v) => v.id !== author.id))}
                  >
                    ×
                  </button>
                </div>{/each}
            </section>{/if}
          {#if game && allowed('authors')}<section class="panel stack">
              <h2>Модераторы модов игры</h2>
              <p class="muted">Права модераторов применяются сразу.</p>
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
                  </button><button
                    onclick={() => removeModerator(moderator.user_id)}
                    disabled={busy}
                  >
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
      </fieldset>{/key}
    {#if data.permissions.delete.value}<div class="editor-secondary-mobile">
        <button class="danger" disabled={busy} onclick={() => (deleteConfirm = true)}>
          Удалить
        </button>
      </div>{/if}
  </div>
  {#if dirty && !saveAtTop}<div class="editor-bottom">
      <span class="muted">Не сохранено</span><button
        class="primary"
        disabled={busy || !dirty || tagsBusy}
        onclick={save}
        aria-label="Сохранить изменения"
      >
        {busy && dirty ? 'Сохранение…' : 'Сохранить'}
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
{#if canManageMedia && addMediaOpen}<dialog
    class="media-dialog"
    aria-labelledby="media-dialog-title"
    use:openMediaDialog
    oncancel={(event) => {
      event.preventDefault();
      closeMediaDialog();
    }}
  >
    <section class="panel stack media-add">
      <div class="media-dialog-heading">
        <h2 id="media-dialog-title">Добавить изображение</h2>
        <button type="button" aria-label="Закрыть" disabled={busy} onclick={closeMediaDialog}>
          <Icon name="close" />
        </button>
      </div>
      <label class="form-field">
        <span>Куда добавить</span><select
          bind:value={mediaType}
          disabled={busy}
          aria-label="Тип изображения"
        >
          <option value="screenshot">Галерея</option><option value="logo"> Обложка </option>
        </select>
      </label>
      <FilePicker
        label="Файл изображения"
        accept="image/*"
        bind:file={mediaFile}
        disabled={busy || Boolean(mediaUrl.trim())}
      />
      <label class="form-field">
        <span>Или ссылка</span><input
          type="url"
          placeholder="https://…"
          aria-label="URL изображения"
          bind:value={mediaUrl}
          disabled={busy || Boolean(mediaFile)}
        />
      </label>
      {#if stage}<div class="notice" role="status">
          {stage}<progress max="100" value={progress}></progress>
        </div>{/if}
      {#if message && errorMessage}<p class="notice error" role="alert">
          {message}
        </p>{/if}
      <div class="media-add-actions">
        <button type="button" onclick={closeMediaDialog} disabled={busy}> Отмена </button><button
          type="button"
          class="primary"
          disabled={busy ||
            (!mediaFile && !mediaUrl.trim()) ||
            Boolean(mediaFile && mediaUrl.trim())}
          onclick={addMedia}
        >
          Добавить
        </button>
      </div>
    </section>
  </dialog>{/if}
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
      position: static;
    }
  }
  .editor-visibility {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    color: var(--muted);
  }
  .editor-visibility select {
    font-size: 14px;
    min-width: 110px;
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
    max-width: 980px;
  }
  .editor-main .panel:has(.relation) {
    max-width: 650px;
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
  .relation {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .relation a {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 8px;
    align-items: center;
    overflow-wrap: anywhere;
  }
  .relation a small {
    display: block;
  }
  .relation-image {
    width: 52px;
    height: 36px;
    object-fit: contain;
    border-radius: 3px;
    background: var(--background);
    flex: none;
  }
  .relation-image.avatar {
    width: 36px;
    border-radius: 50%;
  }
  .relation button {
    padding: 6px 9px;
    min-height: 32px;
  }
  .relation {
    max-width: 650px;
    padding: 7px 8px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--surface);
  }
  .relation:hover,
  .relation:focus-within {
    border-color: var(--muted);
    background: var(--card);
  }
  .relation .check {
    flex: none;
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
    main:has(.editor-bottom) {
      padding-bottom: 90px;
    }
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
    .relation {
      flex-wrap: wrap;
    }
  }
  @media (max-width: 480px) {
    .relation a {
      flex: 1 1 100%;
    }
    .relation .check {
      margin-right: auto;
    }
    .relation button:first-of-type {
      margin-left: auto;
    }
    .relation .check + button {
      margin-left: 0;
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
    gap: 18px;
  }
  @media (max-width: 744px) {
    .catalog-preview-split {
      display: contents;
    }
    .short-editor {
      order: 1;
    }
    .catalog-preview-panel > div.stack {
      order: 2;
    }
    .card-preview-sample {
      order: 3;
    }
    .catalog-preview-panel h2 {
      order: 0;
    }
    .editor-visibility {
      flex: none;
      font-size: 12px;
      gap: 5px;
    }
    .editor-visibility select {
      font-size: 13px;
      min-width: 0;
      padding: 6px 8px;
    }
    .editor-buttons {
      width: 100%;
      gap: 7px;
      justify-content: space-between;
    }
    .editor-buttons button,
    .editor-buttons .cancel-button {
      padding: 7px 10px;
      min-height: 36px;
      font-size: 13px;
    }
    .editor-heading h1 {
      font-size: 23px;
    }
    .editor-breadcrumbs {
      display: flex;
      flex-wrap: nowrap;
      white-space: nowrap;
      overflow: hidden;
      font-size: 12px;
    }
    .editor-breadcrumbs a:nth-of-type(2) {
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .editor-layout {
      margin-top: 7px;
    }
    .editor-layout > .editor-nav {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
    }
    .editor-layout > .editor-nav > button {
      font-size: 12px;
      gap: 4px;
      padding: 7px 5px;
    }
    .editor-layout > .editor-nav > button :global(svg) {
      width: 15px;
      flex: none;
    }
  }
  .mobile-media-link {
    display: none;
  }
  .media-panel {
    scroll-margin-top: 68px;
  }
  @media (max-width: 959px) {
    .mobile-media-link {
      display: flex;
      justify-content: flex-end;
    }
    .mobile-media-link button {
      gap: 5px;
      font-size: 13px;
      padding: 5px 8px;
    }
  }
  .general-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  .general-editor > .panel {
    width: 100%;
  }
  .general-fields {
    grid-area: fields;
  }
  .media-panel {
    grid-area: media;
  }
  .general-relations {
    grid-area: relations;
  }
  .general-editor {
    grid-template-areas: 'fields' 'media' 'relations';
  }
  @media (min-width: 960px) {
    .general-editor {
      grid-template-columns: minmax(0, 1fr) minmax(260px, min(33%, 360px));
      grid-template-areas: 'fields media' 'relations media';
      gap: 20px 24px;
    }
    .general-fields,
    .general-relations {
      background: transparent;
      border: 0;
      padding: 16px 0;
    }
    .media-panel {
      padding: 14px;
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .media-heading > button {
      width: 100%;
    }
  }
  .media-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    max-width: 980px;
    flex-wrap: wrap;
  }
  .media-heading h2 {
    margin-bottom: 4px !important;
  }
  .media-heading p {
    font-size: 13px;
  }
  .media-dialog {
    width: min(520px, calc(100% - 24px));
    max-height: calc(100dvh - 24px);
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--text);
  }
  .media-dialog::backdrop {
    background: #000a;
  }
  .media-add {
    margin: 0;
    padding: 18px;
    background: var(--surface);
  }
  .media-dialog-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .media-dialog-heading h2 {
    margin: 0;
  }
  .media-dialog-heading button {
    padding: 6px;
    flex: none;
  }
  .media-add-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }
  @media (max-width: 600px) {
    .media-heading button {
      width: 100%;
    }
    .media-add-actions button {
      flex: 1;
    }
    .media-panel {
      padding: 10px;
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
      grid-template-columns: repeat(3, minmax(0, 1fr));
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
