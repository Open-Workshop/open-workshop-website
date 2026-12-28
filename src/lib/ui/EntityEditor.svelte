<script lang="ts">
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import ModalDialog from './ModalDialog.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { archiveFormat } from '#lib/archive.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import MediaGallery from '#lib/ui/MediaGallery.svelte';
  import type { PageData } from '../../routes/[kind=entity]/[id=integer]/edit/$types';
  import type { M, Mod, Modpack, Game, Resource } from '#lib/api/types.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { goto, beforeNavigate } from '$app/navigation';
  import { guardUnsavedChanges } from './unsaved-changes.ts';
  import { page } from '$app/state';
  import { onMount, onDestroy, untrack } from 'svelte';
  import CatalogCardView from '#lib/catalog/CatalogCard.svelte';
  import CatalogPreviewOverlay from '#lib/catalog/CatalogPreviewOverlay.svelte';
  import { toHtml } from '#lib/description-codec.js';
  import { invalidateAll } from '$app/navigation';
  import RichEditor from './RichEditor.svelte';
  import EntityPicker from './EntityPicker.svelte';
  import GameTagsEditor from './GameTagsEditor.svelte';
  import Icon from './Icon.svelte';
  import { fallbackImage } from '#lib/config.ts';
  import type { AvatarProfile } from '#lib/avatar.ts';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import { track } from '#lib/analytics.ts';
  import { groupTags, localizedName } from '#lib/tag-groups.ts';
  const { current: language, t, formatSize, dateLabel, plural } = useLanguage();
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
  let tagGroups = $derived(groupTags(tags, t('Основные'), language()));
  let resources = $state<Resource[]>(untrack(() => [...data.resources]));
  let savedResources = $state<Resource[]>([]);
  let nextLocalResourceId = -1;
  let abandonedUploads = $state(0);
  const localFiles = new Map<number, { file: File; url: string; transfer?: M['UploadRead'] }>();
  function releaseLocalFile(id: number) {
    const local = localFiles.get(id);
    if (local) URL.revokeObjectURL(local.url);
    localFiles.delete(id);
    if (local?.transfer && !resources.some((item) => item.id === id))
      abandonedUploads = Math.max(0, abandonedUploads - 1);
  }
  function releaseLocalFiles() {
    for (const id of localFiles.keys()) releaseLocalFile(id);
  }
  onDestroy(releaseLocalFiles);
  function mediaDraft(items = resources) {
    return items
      .map(({ id, type, sort_order }) => ({ id, type, sort_order }))
      .sort((a, b) => a.id - b.id);
  }
  type Related = { id: number; name: string; logo?: string; adult?: boolean };
  let deps = $state<(Related & { optional: boolean })[]>([]);
  let conflicts = $state<Related[]>([]);
  let packMods = $state<(Related & { auto_added: boolean })[]>([]);
  let authors = $state<{ id: number; name: string; profile?: AvatarProfile; owner: boolean }[]>([]);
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
  let saves = $state(0);
  let busy = $state(false);
  let archive = $state<File | null>(null);
  let mediaFile = $state<File | null>(null);
  let mediaUrl = $state('');
  let mediaType = $state('screenshot');
  let addMediaOpen = $state(false);
  function closeMediaDialog() {
    if (busy) return;
    addMediaOpen = false;
    mediaType = 'screenshot';
    mediaFile = null;
    mediaUrl = '';
    message = '';
    errorMessage = false;
  }
  let deleteConfirm = $state(false);
  type Moderator = Omit<PageData['moderators'][number], 'rights_set_id'> & {
    rights_set_id: number | null;
  };
  let moderators = $state<Moderator[]>([]);
  let moderatorUser = $state<{ id: number; name: string } | null>(null);
  let moderatorSet = $state<number | null>(null);
  let moderatorOverride = $state('');
  let moderatorPending = $derived.by(() => {
    if (!moderatorUser || !game || !data.canManageModerators) return null;
    const user_id = moderatorUser.id;
    const current = moderators.find((entry) => entry.user_id === user_id);
    const permissions_override = moderatorOverride.trim() || null;
    if (
      current &&
      current.rights_set_id === moderatorSet &&
      current.permissions_override === permissions_override
    )
      return null;
    return {
      ...current,
      game_id: game.id,
      user_id,
      rights_set_id: moderatorSet,
      permissions_override,
    };
  });
  let graphConflicts = $state<string[]>([]);
  let graphChecked = $state(false);
  let graphMessage = $state('');
  let excludedAuto = new Set<number>();
  let selectedGame = $derived(
    data.kind === 'game' ? data.entity.id : ((data.entity as Mod | Modpack).game_id ?? undefined),
  );
  let mod = $derived(data.kind === 'mod' ? (data.entity as Mod) : null);
  let pack = $derived(data.kind === 'modpack' ? (data.entity as Modpack) : null);
  let game = $derived(data.kind === 'game' ? (data.entity as Game) : null);
  let entity = $derived(mod ?? pack);
  let canEditTags = $derived(allowed('tags') || Boolean(pack && allowed('title')));
  let canManageMedia = $derived(allowed('screenshots') || Boolean(pack && allowed('title')));
  let previewCard = $derived({
    ...data.card,
    name: name.trim() || t('Без названия'),
    shortDescription: short,
    shortHtml: toHtml(short, true),
    adult,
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
    ['general', t('Основное'), 'edit'],
    ['card', t('Карточка'), 'grid'],
    ['parameters', t('Параметры'), 'filter'],
    ...(mod && allowed('new_version') ? [['version', t('Версия'), 'archive']] : []),
    ...(pack && allowed('title') ? [['composition', t('Состав'), 'table']] : []),
    ...(allowed('authors') ? [['access', t('Доступ'), 'user']] : []),
    ...(game && allowed('tags') ? [['tags', t('Теги игры'), 'table']] : []),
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
      moderators: moderators.map(({ user_id, rights_set_id, permissions_override }) => ({
        user_id,
        rights_set_id,
        permissions_override,
      })),
    };
  }
  let mediaDirty = $derived(
    JSON.stringify(mediaDraft()) !== JSON.stringify(mediaDraft(savedResources)) ||
      abandonedUploads > 0,
  );
  let dirty = $derived(
    Boolean(baseline) &&
      (JSON.stringify(draft()) !== JSON.stringify(baseline) ||
        archive !== null ||
        mediaDirty ||
        moderatorPending !== null),
  );
  let pendingMedia = $derived(mediaFile !== null || mediaUrl.trim() !== '');
  beforeNavigate((navigation) => {
    if (
      navigation.shallow &&
      navigation.to?.url.pathname === page.url.pathname &&
      (busy || tagsBusy || addMediaOpen)
    )
      navigation.cancel();
  });
  guardUnsavedChanges(
    () => {
      if (allowLeave) return;
      if (busy || tagsBusy) return t('Операция ещё выполняется. Покинуть страницу?');
      if (dirty || pendingMedia) return t('Есть несохранённые изменения. Покинуть страницу?');
    },
    (navigation) => navigation.shallow && navigation.to?.url.pathname === page.url.pathname,
  );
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
    releaseLocalFiles();
    abandonedUploads = 0;
    resources = data.resources.map((resource) => ({ ...resource }));
    savedResources = data.resources.map((resource) => ({ ...resource }));
    const related = (cards: Related[], id: number): Related => {
      const card = cards.find((candidate) => candidate.id === id);
      return { id, name: card?.name ?? t('Мод #{0}', id), logo: card?.logo, adult: card?.adult };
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
    authors = data.authors.map((author) => ({
      ...author,
      name: author.profile?.username ?? t('Пользователь #{0}', author.id),
    }));
    moderators = data.moderators.map((moderator) => ({
      ...moderator,
      permissions_override: moderator.permissions_override ?? null,
    }));
    resetModerator();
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
      message = cause instanceof Error ? cause.message : t('Не удалось сохранить');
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
      message = t('Проверьте название и длину описания');
      errorMessage = true;
      return;
    }
    if (moderatorPending) stageModerator();
    await run(async () => {
      const id = data.entity.id;
      if (canManageMedia && mediaDirty) {
        await saveMedia();
      }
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
      if (game && data.canManageModerators) {
        const saved = new Map(data.moderators.map((moderator) => [moderator.user_id, moderator]));
        const previous = new Map(
          original.moderators.map((moderator) => [moderator.user_id, moderator]),
        );
        for (const moderator of moderators) {
          const { user_id, rights_set_id, permissions_override } = moderator;
          const before = previous.get(user_id);
          const stored = saved.get(user_id);
          if (
            before?.rights_set_id === rights_set_id &&
            before?.permissions_override === permissions_override
          )
            continue;
          if (
            stored?.rights_set_id === rights_set_id &&
            (stored.permissions_override ?? null) === permissions_override
          )
            continue;
          checked(
            await client.PUT('/games/{game_id}/mod-moderators/{user_id}', {
              params: { path: { game_id: id, user_id } },
              body: { rights_set_id, permissions_override },
            }),
          );
        }
        for (const user_id of previous.keys()) {
          if (!saved.has(user_id) || moderators.some((moderator) => moderator.user_id === user_id))
            continue;
          checked(
            await client.DELETE('/games/{game_id}/mod-moderators/{user_id}', {
              params: { path: { game_id: id, user_id } },
            }),
          );
        }
      }
      if (archive && mod && allowed('new_version')) {
        await uploadFile(
          data.config,
          {
            kind: 'mod_archive',
            owner_type: 'mod',
            owner_id: id,
            mode: 'replace',
            format: archiveFormat(archive.name),
          },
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
      saves++;
    }, t('Изменения сохранены'));
  }
  function addMedia() {
    if (busy || !canManageMedia) return;
    const url = mediaUrl.trim();
    if (!mediaFile) {
      try {
        if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error();
      } catch {
        message = t('Введите полный адрес изображения http:// или https://.');
        errorMessage = true;
        return;
      }
    }
    const id = nextLocalResourceId--;
    let previewUrl = url;
    if (mediaFile) {
      if (!mediaFile.size) {
        message = t('Файл пуст.');
        errorMessage = true;
        return;
      }
      previewUrl = URL.createObjectURL(mediaFile);
      localFiles.set(id, { file: mediaFile, url: previewUrl });
    }
    resources = [
      ...resources,
      {
        id,
        owner_type: ownerType,
        owner_id: data.entity.id,
        type: 'screenshot',
        sort_order: Math.max(-1, ...resources.map((r) => r.sort_order)) + 1,
        url: previewUrl,
      },
    ];
    if (mediaType === 'logo') setCover(id);
    closeMediaDialog();
  }
  function setCover(id: number) {
    if (busy || !canManageMedia) return;
    const cover = resources.find((resource) => resource.id === id);
    if (!cover || cover.type === 'logo') return;
    const screenshots = resources
      .filter((resource) => resource.id !== id)
      .map((resource, sort_order) => ({
        ...resource,
        type: resource.type === 'logo' ? 'screenshot' : resource.type,
        sort_order,
      }));
    resources = [{ ...cover, type: 'logo', sort_order: 0 }, ...screenshots];
  }
  function removeMedia(id: number) {
    if (busy || !canManageMedia) return;
    // Once an upload has started during a failed save, keep it until the next
    // explicit save or discard so its server-side resource can be reconciled.
    if (localFiles.get(id)?.transfer) abandonedUploads++;
    else releaseLocalFile(id);
    resources = resources.filter((resource) => resource.id !== id);
  }
  function moveMedia(id: number, targetId: number) {
    if (busy || !canManageMedia) return;
    const copy = resources.filter((item) => item.type !== 'logo');
    const from = copy.findIndex((item) => item.id === id);
    const to = copy.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    resources = [
      ...resources.filter((item) => item.type === 'logo'),
      ...copy.map((item, sort_order) => ({ ...item, sort_order })),
    ];
  }
  async function fetchResource(id: number) {
    const result = await client.GET('/resources/{resource_id}', {
      params: { path: { resource_id: id } },
    });
    return result.response.status === 404 ? undefined : checked(result);
  }
  function rememberSavedResource(resource: Resource) {
    savedResources = [...savedResources.filter((item) => item.id !== resource.id), { ...resource }];
  }
  async function createMedia(resource: Resource) {
    const local = localFiles.get(resource.id);
    if (!local) {
      const created = checked(
        await client.POST('/resources', {
          body: {
            owner_type: ownerType,
            owner_id: data.entity.id,
            type: 'screenshot',
            url: resource.url,
            sort_order: resource.sort_order,
          },
        }),
      );
      if (!created) throw new Error(t('Не удалось получить добавленное изображение.'));
      return created;
    }
    let transfer = local.transfer;
    if (transfer) {
      const result = await client.GET('/uploads/{upload_id}', {
        params: { path: { upload_id: transfer.id } },
      });
      const status = result.response.status === 404 ? undefined : checked(result)?.status;
      if (status === 'completed' && transfer.resource_id) {
        const uploaded = await fetchResource(transfer.resource_id);
        if (uploaded?.url) return uploaded;
      }
      if (status === 'failed' || !status) {
        // The previous job cannot be retried. Remove any abandoned empty
        // resource reserved for it before allocating a new upload.
        if (transfer.resource_id) {
          const abandoned = await fetchResource(transfer.resource_id);
          if (abandoned?.url) return abandoned;
          if (abandoned)
            checked(
              await client.DELETE('/resources/{resource_id}', {
                params: { path: { resource_id: abandoned.id } },
              }),
            );
        }
        local.transfer = transfer = undefined;
      } else if (status === 'completed') {
        throw new Error(t('Загруженное изображение пока недоступно. Повторите сохранение.'));
      } else if (transfer.expires_at && Date.parse(transfer.expires_at) <= Date.now()) {
        const renewed = checked(
          await client.POST('/uploads/{upload_id}/credential', {
            params: { path: { upload_id: transfer.id } },
          }),
        );
        if (renewed) local.transfer = transfer = renewed;
      }
    }
    const upload = await uploadFile(
      data.config,
      {
        kind: 'resource_image',
        owner_type: 'resource',
        mode: 'create',
        resource_owner_type: ownerType,
        resource_owner_id: data.entity.id,
        resource_type: 'screenshot',
        resource_sort_order: resource.sort_order,
      },
      local.file,
      (s, p) => {
        stage = s;
        progress = p;
      },
      {
        transfer,
        onCreated: (created) => {
          local.transfer = created;
        },
      },
    );
    if (!upload.resource_id) throw new Error(t('Сервис не вернул номер изображения.'));
    const uploaded = await fetchResource(upload.resource_id);
    if (!uploaded?.url)
      throw new Error(t('Загруженное изображение пока недоступно. Повторите сохранение.'));
    return uploaded;
  }
  async function saveMedia() {
    // Create new images as screenshots first; an existing cover stays available
    // until a replacement has actually finished uploading.
    for (const resource of resources.filter((item) => item.id < 0)) {
      const created = await createMedia(resource);
      rememberSavedResource(created);
      resources = resources.map((item) =>
        item.id === resource.id
          ? { ...created, type: item.type, sort_order: item.sort_order }
          : item,
      );
      releaseLocalFile(resource.id);
    }
    const desired = [...resources].sort(
      (a, b) => Number(b.type === 'logo') - Number(a.type === 'logo'),
    );
    for (const resource of desired) {
      const current = savedResources.find((item) => item.id === resource.id);
      if (!current) continue;
      if (current.type === resource.type && current.sort_order === resource.sort_order) continue;
      const updated = checked(
        await client.PATCH('/resources/{resource_id}', {
          params: { path: { resource_id: resource.id } },
          body: { type: resource.type, sort_order: resource.sort_order },
        }),
      );
      if (!updated) throw new Error(t('Не удалось сохранить параметры изображения.'));
      rememberSavedResource(updated);
    }
    for (const stored of savedResources.filter(
      (item) => !resources.some((r) => r.id === item.id),
    )) {
      const result = await client.DELETE('/resources/{resource_id}', {
        params: { path: { resource_id: stored.id } },
      });
      if (result.response.status !== 404) checked(result);
      savedResources = savedResources.filter((item) => item.id !== stored.id);
    }
    for (const [id, local] of localFiles) {
      if (resources.some((item) => item.id === id)) continue;
      if (local.transfer?.resource_id) {
        const result = await client.DELETE('/resources/{resource_id}', {
          params: { path: { resource_id: local.transfer.resource_id } },
        });
        if (result.response.status !== 404) checked(result);
      }
      releaseLocalFile(id);
    }
  }
  async function discardDraft() {
    if (!confirm(t('Отменить несохранённые изменения?'))) return;
    if (errorMessage || [...localFiles.values()].some((local) => local.transfer)) {
      await run(async () => {
        for (const [id, local] of localFiles) {
          if (local.transfer?.resource_id) {
            const result = await client.DELETE('/resources/{resource_id}', {
              params: { path: { resource_id: local.transfer.resource_id } },
            });
            if (result.response.status !== 404) checked(result);
          }
          releaseLocalFile(id);
        }
        await invalidateAll();
      }, '');
      if (errorMessage) return;
    }
    archive = null;
    excludedAuto = new Set();
    graphChecked = false;
    graphConflicts = [];
    graphMessage = '';
    originalKey = '';
    editorRevision++;
    message = '';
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
    }, t('Удалено'));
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
              params: { query: { mods_ids: ids, game_id: pack.game_id } },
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
        ? t('Проверка завершена. Обнаружены конфликты.')
        : t('Зависимости проверены, конфликтов нет.');
      if (addedIds.length)
        graphMessage +=
          t(' Добавлено: ') +
          addedIds.length +
          ' ' +
          plural(addedIds.length, t('мод'), t('мода'), t('модов')) +
          '.';
      if (excluded.length)
        graphMessage +=
          t(' Не включены зависимости: ') + excluded.map((node) => node.mod_name).join(', ') + '.';
    }, '');
  }
  function resetModerator() {
    moderatorUser = null;
    moderatorSet = null;
    moderatorOverride = '';
  }
  function stageModerator() {
    const moderator = moderatorPending;
    if (!moderator || busy) return;
    moderators = moderators.some((entry) => entry.user_id === moderator.user_id)
      ? moderators.map((entry) => (entry.user_id === moderator.user_id ? moderator : entry))
      : [...moderators, moderator];
    resetModerator();
  }
</script>

{#snippet deleteButton()}
  <button
    type="button"
    class="danger"
    disabled={busy || tagsBusy}
    onclick={() => (deleteConfirm = true)}
  >
    <Icon name="trash" />{t('Удалить')}
  </button>
{/snippet}
{#snippet relatedImage(logo: string | undefined)}
  <img
    class="relation-image"
    src={logo || fallbackImage}
    alt=""
    loading="lazy"
    onerror={(event) => {
      if (event.currentTarget.getAttribute('src') !== fallbackImage)
        event.currentTarget.setAttribute('src', fallbackImage);
    }}
  />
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
{#snippet mediaJump()}
  <div class="mobile-media-link">
    <button
      type="button"
      onclick={() =>
        document
          .getElementById('editor-media')
          ?.scrollIntoView({ block: 'start', behavior: 'instant' })}
    >
      <Icon name="image" size={16} />{t('Медиа (')}{resources.length})
    </button>
  </div>
{/snippet}
{#snippet mediaPanel()}
  <section class="panel stack media-panel" id="editor-media">
    <div class="media-heading">
      <div>
        <h2>{t('Медиа')}</h2>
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
          <Icon name="plus" />{t('Добавить изображение')}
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
{/snippet}
<main class="content-width">
  <div class="breadcrumbs editor-breadcrumbs">
    <a href="/">{t('Каталог')}</a><span>›</span><a href={link}>{data.entity.name}</a><span>
      ›
    </span>{t('Редактирование')}
  </div>
  <div class="split-heading editor-heading">
    <div>
      <h1>
        {data.kind === 'game'
          ? t('Редактор игры')
          : data.kind === 'modpack'
            ? t('Редактор модпака')
            : t('Редактор мода')}
      </h1>
    </div>
    <div class="editor-buttons" use:observeSave>
      {#if dirty}<button
          type="button"
          class="cancel-button"
          title={t('Отменить несохранённые изменения')}
          disabled={busy || tagsBusy}
          onclick={discardDraft}
        >
          {t('Отменить')}
        </button>{/if}{#if dirty || tab !== 'tags'}<button
          class="primary"
          disabled={busy || !dirty || tagsBusy}
          onclick={save}
        >
          <Icon name="check" pulse={saves} />{busy && dirty ? t('Сохранение…') : t('Сохранить')}
        </button>{/if}
    </div>
  </div>
  {#if message && !addMediaOpen}<div class="operation-notice notice" class:error={errorMessage}>
      <span role={errorMessage ? 'alert' : 'status'}>{message}</span><button
        aria-label={t('Закрыть уведомление')}
        onclick={() => (message = '')}
      >
        <Icon name="close" />
      </button>
    </div>{/if}
  {#if stage && !addMediaOpen}<div class="notice">
      {stage}<progress max="100" value={progress}></progress>
    </div>{/if}
  <div class="editor-layout entity-editor-layout">
    <nav class="menu-group editor-nav" aria-label={t('Разделы редактора')}>
      {#each tabs as [key, label, icon]}
        <button
          type="button"
          class:active={tab === key}
          aria-current={tab === key ? 'page' : undefined}
          aria-label={key === 'card' ? t('Карточка каталога') : label}
          disabled={busy || tagsBusy}
          onclick={() => switchTab(key)}
        >
          <Icon name={icon} trigger="hover" />{label}
        </button>
      {/each}
      {#if data.permissions.delete.value}<div class="editor-secondary">
          {@render deleteButton()}
        </div>{/if}
    </nav>
    {#key editorRevision}<fieldset class="editor-main" disabled={busy}>
        {#if tab === 'general'}<div class="general-editor">
            <section class="panel stack general-fields">
              {@render mediaJump()}
              <label class="form-field">
                <span>{t('Название')}</span><input
                  bind:value={name}
                  maxlength="128"
                  disabled={!allowed('title') || busy}
                />
              </label><RichEditor
                bind:value={description}
                html={data.description}
                label={t('Полное описание')}
                limit={10000}
                disabled={!allowed('description') || busy}
              />
            </section>
            {@render mediaPanel()}
            {#if mod && allowed('dependencies')}<section class="panel stack general-relations">
                <h2>{t('Зависимости')}</h2>
                <EntityPicker
                  config={data.config}
                  kind="mod"
                  gameId={selectedGame}
                  placeholder={t('Добавить зависимость')}
                  onselect={(v) => {
                    if (v.id !== mod?.id && !deps.some((d) => d.id === v.id))
                      deps = [...deps, { ...v, optional: false }];
                  }}
                />
                {#each deps as dep (dep.id)}<div class="relation">
                    <a href={'/mod/' + dep.id}>
                      {@render relatedImage(dep.logo)}<span>
                        <AdultBadge adult={dep.adult} />{dep.name}
                      </span>
                    </a><label class="check">
                      <input type="checkbox" bind:checked={dep.optional} />{t('Необязательная')}
                    </label><button
                      aria-label={t('Удалить зависимость')}
                      onclick={() => (deps = deps.filter((d) => d.id !== dep.id))}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>{/each}
                <h2>{t('Конфликты')}</h2>
                <EntityPicker
                  config={data.config}
                  kind="mod"
                  gameId={selectedGame}
                  placeholder={t('Добавить конфликт')}
                  onselect={(v) => {
                    if (v.id !== mod?.id && !conflicts.some((d) => d.id === v.id))
                      conflicts = [...conflicts, v];
                  }}
                />
                {#each conflicts as conf (conf.id)}<div class="relation">
                    <a href={'/mod/' + conf.id}>
                      {@render relatedImage(conf.logo)}<span>
                        <AdultBadge adult={conf.adult} />{conf.name}
                      </span>
                    </a><button
                      aria-label={t('Удалить') + ' ' + conf.name}
                      onclick={() => (conflicts = conflicts.filter((c) => c.id !== conf.id))}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>{/each}
              </section>{/if}
          </div>
        {:else if tab === 'card'}<div class="general-editor card-editor">
            <section class="panel stack catalog-preview-panel general-fields">
              {@render mediaJump()}
              <h2>{t('Карточка в каталоге')}</h2>
              <div class="stack">
                <h3>{t('Таблица')}</h3>
                <div class="catalog-row-preview">
                  <CatalogCardView
                    card={previewCard}
                    mode="table"
                    href={link}
                    previewOnly
                    expanded={previewMode === 'table'}
                    onopen={(trigger) => togglePreview('table', trigger)}
                  />
                  {#if previewMode === 'table' && !mobilePreview}<CatalogPreviewOverlay
                      card={previewCard}
                      mode="table"
                      onClose={closePreview}
                    />{/if}
                </div>
              </div>
              <div class="catalog-preview-split">
                <div class="stack card-preview-sample">
                  <h3>{t('Карточка')}</h3>
                  <div class="catalog-grid-preview">
                    <CatalogCardView
                      card={previewCard}
                      href={link}
                      previewOnly
                      expanded={previewMode === 'grid'}
                      onopen={(trigger) => togglePreview('grid', trigger)}
                    />{#if previewMode === 'grid' && !mobilePreview}<CatalogPreviewOverlay
                        card={previewCard}
                        onClose={closePreview}
                      />{/if}
                  </div>
                </div>
                <div class="short-editor">
                  <RichEditor
                    bind:value={short}
                    html={data.shortHtml}
                    label={t('Краткое описание')}
                    limit={256}
                    disabled={!allowed('short_description') || busy}
                  />
                </div>
              </div>
            </section>
            {@render mediaPanel()}
          </div>
        {:else if tab === 'parameters'}
          <div class="parameters-layout">
            {#if entity}
              <section class="panel stack parameter-publication">
                <h2>{t('Публикация')}</h2>
                <label class="form-field">
                  <span>{t('Видимость')}</span>
                  <select
                    bind:value={visibility}
                    disabled={!allowed('title')}
                    aria-label={t('Видимость')}
                  >
                    <option value={0}>{t('Публичный')}</option>
                    <option value={1}>{t('По ссылке')}</option>
                    <option value={2}>{t('Приватный')}</option>
                  </select>
                </label>
                <label class="adult-option">
                  <input type="checkbox" bind:checked={adult} disabled={!allowed('title')} />
                  <span>
                    <strong>{t('Контент 18+')}</strong><small>
                      {t('Скрывать из каталога при выборе «Без 18+».')}
                    </small>
                  </span>
                </label>
              </section>
              {#if selectedGame}
                <section class="panel stack parameter-tags">
                  <h2>{t('Теги')} <span class="muted tag-count">{tags.length}</span></h2>
                  {#if canEditTags}<EntityPicker
                      config={data.config}
                      kind="tag"
                      gameId={selectedGame}
                      excludedIds={tags.map((tag) => tag.id)}
                      placeholder={t('Найти тег')}
                      onselect={(v) => {
                        if (!tags.some((t) => t.id === v.id))
                          tags = [...tags, { ...v, game_id: selectedGame! }];
                      }}
                    />{/if}
                  {#each tagGroups as group (group.id)}
                    <div class="parameter-tag-group">
                      <h3>{group.name}</h3>
                      <div class="chips">
                        {#each group.tags as tag (tag.id)}
                          <button
                            class="tag"
                            disabled={!canEditTags}
                            aria-label={t('Удалить тег ') + tag.name}
                            onclick={() => (tags = tags.filter((v) => v.id !== tag.id))}
                          >
                            {tag.name}<Icon name="close" size={13} />
                          </button>
                        {/each}
                      </div>
                    </div>
                  {:else}<p class="muted">{t('Теги ещё не выбраны')}</p>{/each}
                </section>
              {/if}
              {#if mod}
                <section class="panel stack parameter-links">
                  <h2>{t('Ссылки')}</h2>
                  <label class="form-field">
                    <span>{t('Git-репозиторий')}</span><input
                      type="url"
                      bind:value={gitUrl}
                      disabled={!allowed('title')}
                      placeholder="https://github.com/…"
                    />
                  </label>
                </section>
              {/if}
            {:else if game}
              <section class="panel stack">
                <h2>{t('Тип продукта')}</h2>
                <label class="form-field">
                  <span>{t('Тип')}</span><select bind:value={gameType} disabled={!allowed('title')}>
                    <option value="game">{t('Игра')}</option><option value="app">
                      {t('Приложение')}
                    </option>
                  </select>
                </label>
              </section>
              <section class="panel stack">
                <h2>{t('Жанры')}</h2>
                {#if allowed('genres')}<EntityPicker
                    config={data.config}
                    kind="genre"
                    excludedIds={genres.map((genre) => genre.id)}
                    placeholder={t('Добавить жанр')}
                    onselect={(v) => {
                      if (!genres.some((g) => g.id === v.id)) genres = [...genres, v];
                    }}
                  />{/if}
                <div class="chips">
                  {#each genres as genre (genre.id)}<button
                      class="tag"
                      onclick={() => (genres = genres.filter((v) => v.id !== genre.id))}
                      disabled={!allowed('genres')}
                    >
                      {localizedName(genre, language())}<Icon name="close" size={13} />
                    </button>{/each}
                </div>
              </section>
            {/if}
          </div>
        {:else if tab === 'version'}
          {#if mod && allowed('new_version')}<section class="panel stack">
              <h2>{t('Файлы мода')}</h2>
              <p class="muted">
                {t('Текущий архив:')}
                {formatSize(mod.size_direct)}
                {t('· Обновлён')}
                {dateLabel(mod.file_updated_at ?? mod.updated_at).split(' · ')[0]}
              </p>
              <h3>{t('Загрузить новую версию')}</h3>
              <FilePicker label={t('Архив мода')} archive bind:file={archive} disabled={busy} />
            </section>{/if}
        {:else if tab === 'composition'}
          {#if pack && allowed('title')}<section class="panel stack">
              <h2>{t('Состав модпака')} <span class="muted">({packMods.length})</span></h2>
              <EntityPicker
                config={data.config}
                kind="mod"
                gameId={selectedGame}
                placeholder={t('Добавить мод')}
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
                {t('Проверить зависимости и конфликты')}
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
                      <AdultBadge adult={item.adult} />{item.name}{#if item.auto_added}<small
                          class="muted"
                        >
                          {t('Автоматически')}
                        </small>{/if}
                    </span>
                  </a><button
                    onclick={() => movePack(index, -1)}
                    aria-label={t('Выше')}
                    disabled={index === 0}
                  >
                    <Icon name="arrow-up" size={16} />
                  </button><button
                    onclick={() => movePack(index, 1)}
                    aria-label={t('Ниже')}
                    disabled={index === packMods.length - 1}
                  >
                    <Icon name="arrow-down" size={16} />
                  </button><button
                    onclick={() => {
                      if (busy) return;
                      excludedAuto.add(item.id);
                      packMods = packMods.filter((v) => v.id !== item.id);
                      void checkPack();
                    }}
                    aria-label={t('Удалить')}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>{/each}
            </section>{/if}
        {:else if tab === 'access'}
          {#if allowed('authors')}<section class="panel stack">
              <h2>{t('Авторы')}</h2>
              <p class="muted">{t('Изменения списка авторов вступят в силу после сохранения.')}</p>
              <EntityPicker
                config={data.config}
                kind="profile"
                placeholder={t('Найти пользователя')}
                onselect={(v) => {
                  if (!authors.some((a) => a.id === v.id))
                    authors = [...authors, { ...v, owner: false }];
                }}
              />
              {#each authors as author (author.id)}<div class="relation">
                  <a href={'/user/' + author.id}>
                    <ProfileIdentity
                      name={author.name}
                      profile={author.profile}
                      manager={data.config.manager}
                      size={36}
                    />
                  </a><label class="check">
                    <input type="checkbox" bind:checked={author.owner} />{t('Владелец')}
                  </label><button
                    aria-label={t('Удалить') + ' ' + author.name}
                    onclick={() => (authors = authors.filter((v) => v.id !== author.id))}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>{/each}
            </section>{/if}
          {#if game && data.canManageModerators}<section class="panel stack">
              <h2>{t('Модераторы модов игры')}</h2>
              <p class="muted">{t('Права модераторов вступят в силу после сохранения.')}</p>
              {#each moderators as moderator (moderator.user_id)}<div class="relation">
                  <a href={'/user/' + moderator.user_id}>
                    {t('Пользователь #')}{moderator.user_id} · {data.rightsSets.find(
                      (set) => set.id === moderator.rights_set_id,
                    )?.name ??
                      moderator.rights_set_id ??
                      t('По умолчанию')}
                  </a><button
                    onclick={() => {
                      moderatorUser = { id: moderator.user_id, name: '#' + moderator.user_id };
                      moderatorSet = moderator.rights_set_id;
                      moderatorOverride = moderator.permissions_override ?? '';
                    }}
                  >
                    {t('Изменить')}
                  </button><button
                    aria-label={t('Удалить модератора') + ' #' + moderator.user_id}
                    onclick={() => {
                      moderators = moderators.filter(
                        (entry) => entry.user_id !== moderator.user_id,
                      );
                      if (moderatorUser?.id === moderator.user_id) resetModerator();
                    }}
                    disabled={busy}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>{/each}{#if moderatorUser}<p>
                  {moderatorUser.name}
                  <button aria-label={t('Отмена')} onclick={resetModerator}>
                    <Icon name="close" size={16} />
                  </button>
                </p>{:else}<EntityPicker
                  config={data.config}
                  kind="profile"
                  placeholder={t('Выбрать модератора')}
                  excludedIds={moderators.map((entry) => entry.user_id)}
                  onselect={(v) => (moderatorUser = v)}
                />{/if}<label class="form-field">
                <span>{t('Набор прав')}</span><select
                  bind:value={moderatorSet}
                  disabled={!moderatorUser || busy}
                >
                  <option value={null}>
                    {t('По умолчанию')}
                  </option>{#each data.rightsSets as set}<option value={set.id}>
                      {set.name}
                    </option>{/each}
                </select>
              </label><label class="form-field">
                <span>{t('Индивидуальные права')}</span><textarea
                  rows="3"
                  bind:value={moderatorOverride}
                  disabled={!moderatorUser || busy}></textarea>
              </label><button onclick={stageModerator} disabled={!moderatorPending || busy}>
                {t('Применить к черновику')}
              </button>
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
        {@render deleteButton()}
      </div>{/if}
  </div>
  {#if dirty && !saveAtTop}<div class="editor-bottom">
      <span class="muted">{t('Не сохранено')}</span><button
        class="primary"
        disabled={busy || !dirty || tagsBusy}
        onclick={save}
        aria-label={t('Сохранить изменения')}
      >
        {busy && dirty ? t('Сохранение…') : t('Сохранить')}
      </button>
    </div>{/if}
</main>
{#if previewMode && mobilePreview}
  <CatalogPreviewOverlay card={previewCard} mobile onClose={closePreview} />
{/if}
{#if canManageMedia && addMediaOpen}<ModalDialog
    class="media-dialog"
    aria-labelledby="media-dialog-title"
    {busy}
    onDismiss={closeMediaDialog}
  >
    <section class="panel stack media-add">
      <div class="media-dialog-heading">
        <h2 id="media-dialog-title">{t('Добавить изображение')}</h2>
        <button type="button" aria-label={t('Закрыть')} disabled={busy} onclick={closeMediaDialog}>
          <Icon name="close" />
        </button>
      </div>
      <label class="form-field">
        <span>{t('Куда добавить')}</span><select
          bind:value={mediaType}
          disabled={busy}
          aria-label={t('Тип изображения')}
        >
          <option value="screenshot">{t('Галерея')}</option><option value="logo">
            {t('Обложка')}
          </option>
        </select>
      </label>
      <FilePicker
        label={t('Файл изображения')}
        accept="image/*"
        bind:file={mediaFile}
        disabled={busy || Boolean(mediaUrl.trim())}
      />
      <label class="form-field">
        <span>{t('Или ссылка')}</span><input
          type="url"
          placeholder="https://…"
          aria-label={t('URL изображения')}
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
        <button type="button" onclick={closeMediaDialog} disabled={busy}>
          {t('Отмена')}
        </button><button
          type="button"
          class="primary"
          disabled={busy ||
            (!mediaFile && !mediaUrl.trim()) ||
            Boolean(mediaFile && mediaUrl.trim())}
          onclick={addMedia}
        >
          {t('Добавить')}
        </button>
      </div>
    </section>
  </ModalDialog>{/if}
{#if deleteConfirm}<ModalDialog
    class="modal"
    aria-label={t('Подтверждение удаления')}
    {busy}
    onDismiss={() => (deleteConfirm = false)}
  >
    <div class="panel stack">
      <h2>{t('Удалить')} {data.entity.name}?</h2>
      <p>{t('Подтвердите удаление.')}</p>
      <div class="editor-buttons">
        <button onclick={() => (deleteConfirm = false)}>{t('Отмена')}</button><button
          class="danger"
          disabled={busy}
          onclick={remove}
        >
          {t('Удалить')}
        </button>
      </div>
    </div>
  </ModalDialog>{/if}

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
  :global(.modal) {
    border: 0;
    background: transparent;
    color: inherit;
    width: min(440px, 94%);
    padding: 0;
  }
  :global(.modal::backdrop) {
    background: #0009;
  }
  :global(.modal) .panel {
    max-width: 440px;
  }
  @media (max-width: 744px) {
    main:has(.editor-bottom) {
      --editor-status-bottom: 76px;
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
    .catalog-preview-panel h2,
    .catalog-preview-panel .mobile-media-link {
      order: 0;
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
  .parameters-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
    gap: 16px;
    align-items: start;
    max-width: 980px;
  }
  .parameters-layout .panel {
    padding: 18px;
    gap: 14px;
  }
  .parameters-layout h2 {
    margin: 0;
  }
  .parameter-publication {
    grid-column: 1;
  }
  .parameter-tags {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .parameter-links {
    grid-column: 1;
  }
  .adult-option {
    border-top: 1px solid var(--border);
    padding-top: 14px;
    display: flex;
    gap: 10px;
    align-items: flex-start;
    cursor: pointer;
  }
  .adult-option input {
    flex: none;
    margin-top: 2px;
  }
  .adult-option span {
    display: grid;
    gap: 4px;
  }
  .adult-option small {
    color: var(--muted);
    font-size: 13px;
    line-height: 1.4;
  }
  .tag-count {
    font-size: 13px;
    font-weight: 400;
    margin-left: 5px;
  }
  .parameter-tag-group {
    border-top: 1px solid var(--border);
    padding-top: 12px;
    display: grid;
    gap: 8px;
  }
  .parameter-tag-group h3 {
    margin: 0;
    font-size: 14px;
    color: var(--secondary);
  }
  .parameter-tag-group .tag {
    min-height: 30px;
    padding: 4px 8px;
  }
  @media (max-width: 840px) {
    .parameters-layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .parameter-publication,
    .parameter-tags,
    .parameter-links {
      grid-column: auto;
      grid-row: auto;
    }
    .parameters-layout .panel {
      padding: 14px;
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
  .general-editor.card-editor {
    grid-template-areas: 'fields' 'media';
  }
  @media (min-width: 960px) {
    .general-editor {
      grid-template-columns: minmax(0, 1fr) minmax(260px, min(33%, 360px));
      grid-template-areas: 'fields media' 'relations media';
      gap: 20px 24px;
    }
    .general-editor.card-editor {
      grid-template-areas: 'fields media';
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

  :global(.media-dialog) {
    width: min(520px, calc(100% - 24px));
    max-height: calc(100dvh - 24px);
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--text);
  }
  .media-add {
    margin: 0;
    padding: 18px;
    background: var(--surface);
  }
  :global(.media-dialog-heading) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  :global(.media-dialog-heading) h2 {
    margin: 0;
  }
  :global(.media-dialog-heading) button {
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
