<script lang="ts">
  import UploadProgress from '#lib/ui/UploadProgress.svelte';
  import type { UploadState } from '#lib/api/upload-progress.ts';
  import FileCard from '#lib/builds/FileCard.svelte';
  import SegmentedControl from './SegmentedControl.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from './Icon.svelte';
  import {
    localFile,
    sendBuildFiles,
    createVersion,
    tagsFor,
    type LocalFile,
  } from '#lib/builds/files.ts';
  import Tags from '#lib/builds/Tags.svelte';
  import type { M } from '#lib/api/types.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import RichEditor from '#lib/ui/RichEditor.svelte';
  import { managerClient, checked } from '#lib/api/browser.ts';

  import { goto } from '$app/navigation';
  import { guardUnsavedChanges } from './unsaved-changes.ts';
  import { untrack } from 'svelte';
  import type { PageData } from '../../routes/[kind=entity]/add/$types';
  const { t } = useLanguage();
  let { data }: { data: PageData } = $props();
  let name = $state('');
  let description = $state('');
  let game = $state<{ id: number; name: string; logo?: string } | null>(
    untrack(() => data.initialGame),
  );
  let type = $state<'game' | 'app'>('game');
  let adult = $state(false);
  let file = $state<File | null>(null);
  let files = $state<LocalFile[]>([]);
  let version = $state('');
  let releaseKey: string | undefined;
  let tags = $state.raw<M['TagRead'][]>([]);
  let stub = $state(false);
  let permitted = $state(false);

  $effect(() => {
    const id = game?.id;
    const controller = new AbortController();
    const signal = controller.signal;
    if (data.kind !== 'mod') return;
    stub = false;
    permitted = false;
    tags = [];
    untrack(() => {
      for (const item of files) item.tags = [];
    });
    if (!id) return;
    void tagsFor(managerClient(data.config), id, signal)
      .then((v) => {
        if (!signal.aborted) tags = v;
      })
      .catch(() => {});
    void fetch(data.config.access + '/game/' + id, {
      method: 'POST',
      credentials: 'include',
      signal,
    })
      .then(async (res) => {
        if (res.ok) {
          const access = await res.json();
          if (!signal.aborted) permitted = access.publish_stub?.value === true;
        }
      })
      .catch(() => {});
    return () => controller.abort();
  });
  $effect(() => {
    const chosen = file;
    if (chosen) {
      files.push(localFile(chosen));
      file = null;
    }
  });

  let upload = $state<UploadState>();
  let message = $state('');
  let busy = $state(false);
  let createdId = $state<number | null>(null);
  let fieldsLocked = $derived(busy || createdId !== null);
  let completed = false;
  guardUnsavedChanges(
    () => {
      if (completed) return;
      if (busy) return t('Операция ещё выполняется. Покинуть страницу?');
      if (
        name ||
        description ||
        game?.id !== data.initialGame?.id ||
        files.length ||
        version ||
        adult ||
        type !== 'game'
      )
        return t('Есть несохранённые изменения. Покинуть страницу?');
    },
    (navigation) =>
      navigation.shallow && navigation.to?.url.pathname === '/mod/' + createdId + '/edit',
  );
  let label = $derived(
    data.kind === 'game'
      ? t('Создание игры')
      : data.kind === 'modpack'
        ? t('Создание модпака')
        : t('Создание мода'),
  );
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (
      !name.trim() ||
      !description.trim() ||
      description.length > 256 ||
      (data.kind !== 'game' && !game) ||
      (data.kind === 'mod' && !stub && (!files.length || !version.trim()))
    ) {
      message = !name.trim()
        ? t('Введите название.')
        : !description.trim()
          ? t('Добавьте краткое описание.')
          : description.length > 256
            ? t('Краткое описание слишком длинное.')
            : !game
              ? t('Выберите игру.')
              : !version.trim()
                ? t('Введите название версии.')
                : t('Выберите архив.');
      return;
    }
    busy = true;
    message = '';
    upload = { stage: t('Создание записи'), name: '' };
    const client = managerClient(data.config);
    const common = { name: name.trim(), short_description: description, description };
    try {
      if (!createdId) {
        const entity =
          data.kind === 'game'
            ? checked(await client.POST('/games', { body: { ...common, type } }))
            : data.kind === 'modpack'
              ? checked(
                  await client.POST('/modpacks', {
                    body: {
                      ...common,
                      source: 'local',
                      without_author: false,
                      game_id: game!.id,
                      public: 2,
                      adult,
                    },
                  }),
                )
              : checked(
                  await client.POST('/mods', {
                    body: {
                      ...common,
                      source: 'local',
                      without_author: false,
                      game_id: game!.id,
                      public: stub ? 0 : 2,
                      publish_stub: stub,
                      adult,
                    },
                  }),
                );
        if (!entity) throw new Error(t('Не получен ID созданной записи'));
        createdId = entity.id;
      }
      if (data.kind === 'mod' && !stub) {
        releaseKey ??= crypto.randomUUID();
        const vid = await createVersion(client, createdId, version, releaseKey);
        // Reloading during the initial transfer must reopen this draft.
        await goto('/mod/' + createdId + '/edit?tab=version', { shallow: true, replace: true });

        await sendBuildFiles(
          data.config,
          createdId,
          files.map((local) => ({ local, version_id: vid })),
          (state) => (upload = state),
        );
        for (const entry of files) {
          const build_id = entry.id!;
          const previous = new Set(entry.savedTags?.ids ?? []);
          const add = entry.tags.filter((id) => !previous.delete(id));
          if (add.length || previous.size) {
            const saved = checked(
              await client.PATCH('/mods/{mod_id}/builds/{build_id}', {
                params: { path: { mod_id: createdId, build_id } },
                body: {
                  revision: entry.savedTags?.revision ?? 0,
                  tag_ids: { add, remove: [...previous] },
                },
              }),
            )!;
            entry.savedTags = { revision: saved.revision, ids: [...entry.tags] };
          }
        }
      }
      completed = true;
      await goto(
        '/' +
          data.kind +
          '/' +
          createdId +
          (stub ? '' : data.kind === 'mod' ? '/edit?tab=version' : '/edit'),
      );
    } catch (cause) {
      message = cause instanceof Error ? cause.message : t('Ошибка создания');
    } finally {
      busy = false;
      upload = undefined;
    }
  }
</script>

<svelte:head>
  <title>{label} · Open Workshop</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width add-page" class:wide={data.kind === 'mod'}>
  {#if data.kind === 'mod'}<div class="breadcrumbs">
      <a href="/">{t('Каталог')}</a><span>›</span>{label}
    </div>{:else}<a class="action quiet back" href="/">
      <Icon name="arrow-left" size={16} />{t('К каталогу')}
    </a>{/if}
  <form class="stack" onsubmit={submit}>
    <h1>{label}</h1>
    <div class="columns">
      <section class="stack">
        {#if data.kind === 'mod'}<h2>{t('Страница мода')}</h2>{/if}
        <label class="form-field">
          <span class="field-label">{t('Название *')}</span>
          <input
            bind:value={name}
            maxlength="128"
            required
            disabled={fieldsLocked}
            placeholder={data.kind === 'game'
              ? t('Например, RimWorld')
              : data.kind === 'modpack'
                ? t('Например, Новая колония')
                : t('Например, Русификатор Miho')}
          />
        </label>
        {#if data.kind === 'game'}
          <fieldset disabled={fieldsLocked}>
            <legend class="field-label">{t('Тип страницы')}</legend>
            <div class="types">
              {#each ['game', 'app'] as option}
                <label>
                  <input type="radio" name="type" value={option} bind:group={type} />
                  <Icon name={option} size={17} />{option === 'game' ? t('Игра') : t('Приложение')}
                </label>
              {/each}
            </div>
          </fieldset>
        {:else}
          <div class="game-row">
            <div class="form-field">
              <span class="field-label">{t('Игра')} *</span>
              <EntityPicker
                config={data.config}
                kind="game"
                selected={game}
                placeholder={t('Выбрать игру')}
                disabled={fieldsLocked}
                onselect={(v) => (game = v)}
              />
            </div>
            <label class="check">
              <input type="checkbox" bind:checked={adult} disabled={fieldsLocked} />{t(
                'Контент 18+',
              )}
            </label>
          </div>
        {/if}
        <RichEditor
          bind:value={description}
          label={t('Краткое описание')}
          compact
          hint={t('Текст для карточки в каталоге')}
          limit={256}
          required
          disabled={fieldsLocked}
        />
      </section>
      {#if data.kind === 'mod'}
        <section class="stack first-release">
          {#if permitted}
            <SegmentedControl
              stretch
              label={t('Создание мода')}
              value={stub}
              disabled={fieldsLocked}
              options={[
                { value: false, label: t('С первой версией') },
                { value: true, label: t('Без версии') },
              ]}
              onchange={(value) => (stub = value)}
            />
          {/if}
          {#if stub}
            <div class="stub">
              <Icon name="copy" size={26} />
              <div>
                <h2>{t('Мод-заглушка')}</h2>
                <p>
                  {t(
                    'В каталоге появится страница мода без кнопки скачивания. Первую версию можно добавить позже.',
                  )}
                </p>
              </div>
            </div>
          {:else}
            <label class="form-field">
              <span class="field-label">{t('Название версии')} *</span>
              <input
                bind:value={version}
                disabled={fieldsLocked}
                placeholder="1.0.0"
                required
                maxlength="128"
              />
            </label>
            <b>{t('Билды')}</b>
            {#each files as entry, i (entry.file)}
              <FileCard
                name={entry.file.name}
                size={entry.file.size}
                pending={entry.id
                  ? t('Завершено')
                  : entry.accepted
                    ? t('Файл принят')
                    : !busy
                      ? t('Загрузится при создании черновика')
                      : undefined}
                disabled={busy || !!entry.id || !!entry.accepted}
                remove={() => files.splice(i, 1)}
              >
                {#if game}<Tags
                    inline
                    {tags}
                    bind:ids={entry.tags}
                    disabled={busy}
                    label={t('Добавить тег')}
                  />{/if}
              </FileCard>
            {/each}
            <FilePicker
              label={files.length ? t('Добавить ещё файл') : t('Выбрать файл')}
              archive
              compact
              bind:file
              disabled={busy}
            />
            <small class="note">
              <Icon name="info" size={17} />{t(
                'Связи можно настроить отдельно для каждого файла в редакторе мода.',
              )}
            </small>
          {/if}
        </section>
      {/if}
    </div>
    {#if upload}<UploadProgress state={upload} />{/if}
    {#if message}<p role="alert" class="notice error">{message}</p>{/if}
    <div class="submit-row">
      <small>
        {#if data.kind !== 'game' && !stub}<Icon name="lock" size={15} />{/if}
        {data.kind === 'mod'
          ? stub
            ? ''
            : t('До публикации файлы доступны только редакторам.')
          : data.kind === 'modpack'
            ? t('Добавьте моды в редакторе до публикации.')
            : t('Обложку и жанры можно добавить в редакторе.')}
      </small>
      <div class="buttons">
        <a class="action" href="/">{t('Отмена')}</a>
        <button type="submit" class="primary" disabled={busy}>
          {#if data.kind === 'mod'}<Icon name={stub ? 'upload' : 'plus'} size={16} />{/if}
          {busy
            ? t('Выполняется…')
            : createdId
              ? t('Повторить загрузку')
              : data.kind === 'mod'
                ? stub
                  ? t('Опубликовать')
                  : t('Создать черновик')
                : data.kind === 'modpack'
                  ? t('Создать модпак')
                  : t('Создать игру')}
        </button>
      </div>
    </div>
  </form>
</main>

<style>
  .add-page {
    max-width: 720px;
    padding-inline: 16px;
  }
  .back {
    margin-bottom: 8px;
    font-size: 13px;
  }
  form {
    gap: 18px;
  }
  h1 {
    margin-bottom: 4px;
  }
  .game-row,
  .submit-row,
  .buttons,
  .submit-row small {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .game-row {
    align-items: end;
    gap: clamp(12px, 2vw, 28px);
  }
  .game-row .form-field {
    flex: 1;
  }
  .check {
    min-height: 40px;
    font-size: 14px;
    color: var(--secondary);
  }
  fieldset {
    border: 0;
    min-width: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    margin-bottom: 6px;
    padding: 0;
  }
  .types {
    display: flex;
    border-radius: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    padding: 3px;
  }
  .types label {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 32px;
    transition:
      background-color 160ms ease,
      color 160ms ease;
    color: var(--secondary);
    border-radius: 3px;
  }
  .types input {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .types label:hover {
    background: var(--card);
  }
  .types label:has(:checked) {
    background: var(--control);
    color: var(--text);
    font-weight: bold;
  }
  .types label:has(:focus-visible) {
    outline: 2px solid var(--focus);
  }
  fieldset:disabled {
    opacity: 0.6;
  }
  .submit-row {
    margin-top: 3px;
    border-top: 1px solid var(--border);
    padding-top: 16px;
    justify-content: space-between;
  }
  .submit-row small {
    gap: 7px;
    color: var(--muted);
    font-size: 13px;
  }
  .submit-row small :global(svg) {
    flex-shrink: 0;
  }
  .buttons {
    flex: none;
  }
  .buttons a,
  .buttons button {
    min-height: 40px;
    padding: 8px 14px;
  }
  .buttons a {
    color: var(--secondary);
  }
  @media (max-width: 744px) {
    .add-page {
      padding: 16px 13px;
    }
    .submit-row {
      flex-direction: column;
      align-items: stretch;
    }
    .buttons a {
      flex: 1;
    }
    .buttons button {
      flex: 2;
    }
    form {
      gap: 13px;
    }
    h1 {
      font-size: 25px;
    }
    .check {
      font-size: 13px;
      gap: 6px;
    }
  }
  @media (max-width: 365px) {
    .game-row {
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
    }
    .buttons {
      gap: 6px;
    }
    .buttons a,
    .buttons button {
      padding-inline: 6px;
    }
  }

  .add-page.wide {
    max-width: 1134px;
  }
  .columns {
    display: grid;
    align-items: start;
    gap: 32px;
  }
  .columns section {
    min-width: 0;
  }
  .wide h1 {
    border-bottom: 1px solid var(--border);
    padding-bottom: 18px;
    margin-bottom: 12px;
  }
  .stub,
  .note {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    color: var(--muted);
  }
  .note :global(svg),
  .stub :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--link);
  }
  .note {
    font-size: 14px;
  }
  .stub {
    border-radius: 5px;
    border: 1px solid var(--border);
    padding: 20px;
    background: var(--surface);
  }
  .stub p {
    margin: 6px 0 0;
  }
  .wide h2 {
    color: var(--text);
    font-size: 20px;
    margin: 0;
  }
  .first-release :global(.segments button) {
    min-height: 40px;
    font-size: 15px;
  }
  .wide :global(.field-label) {
    font-size: 15px;
  }
  .wide .buttons :is(button, a) {
    min-height: 41px;
    padding-inline: 20px;
  }
  @media (min-width: 850px) {
    .wide .columns {
      grid-template-columns: minmax(0, 1.11fr) minmax(0, 1fr);
      gap: 42px;
    }
    .first-release {
      border-left: 1px solid var(--border);
      padding-left: 42px;
      min-height: 100%;
    }
    .wide .submit-row {
      margin-top: 12px;
      padding-top: 21px;
    }
  }
</style>
