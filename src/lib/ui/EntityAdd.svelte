<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from './Icon.svelte';
  import { archiveFormat } from '#lib/archive.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import RichEditor from '#lib/ui/RichEditor.svelte';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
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
  let progress = $state(0);
  let stage = $state('');
  let message = $state('');
  let busy = $state(false);
  let createdId = $state<number | null>(null);
  let fieldsLocked = $derived(busy || createdId !== null);
  let completed = false;
  guardUnsavedChanges(() => {
    if (completed) return;
    if (busy) return t('Операция ещё выполняется. Покинуть страницу?');
    if (
      name ||
      description ||
      game?.id !== data.initialGame?.id ||
      file ||
      adult ||
      type !== 'game'
    )
      return t('Есть несохранённые изменения. Покинуть страницу?');
  });
  let label = $derived(
    data.kind === 'game'
      ? t('Создание игры')
      : data.kind === 'modpack'
        ? t('Создание модпака')
        : t('Загрузка мода'),
  );
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    if (
      !name.trim() ||
      !description.trim() ||
      description.length > 256 ||
      (data.kind !== 'game' && !game) ||
      (data.kind === 'mod' && !file)
    ) {
      message = !name.trim()
        ? t('Введите название.')
        : !description.trim()
          ? t('Добавьте краткое описание.')
          : description.length > 256
            ? t('Краткое описание слишком длинное.')
            : !game
              ? t('Выберите игру.')
              : t('Выберите архив.');
      return;
    }
    busy = true;
    message = '';
    stage = t('Создание записи');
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
                      public: 2,
                      adult,
                    },
                  }),
                );
        if (!entity) throw new Error(t('Не получен ID созданной записи'));
        createdId = entity.id;
      }
      if (data.kind === 'mod' && file)
        await uploadFile(
          data.config,
          {
            kind: 'mod_archive',
            owner_type: 'mod',
            owner_id: createdId,
            mode: 'create',
            format: archiveFormat(file.name),
          },
          file,
          (state, p) => {
            stage = state;
            progress = p;
          },
        );
      completed = true;
      await goto('/' + data.kind + '/' + createdId + '/edit');
    } catch (cause) {
      message = cause instanceof Error ? cause.message : t('Ошибка создания');
    } finally {
      busy = false;
      stage = '';
    }
  }
</script>

<svelte:head>
  <title>{label} · Open Workshop</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width add-page">
  <a class="back" href="/"><Icon name="arrow-left" size={16} />{t('К каталогу')}</a>
  <form class="stack" onsubmit={submit}>
    <h1>{label}</h1>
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
          <input type="checkbox" bind:checked={adult} disabled={fieldsLocked} />{t('Контент 18+')}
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
    {#if data.kind === 'mod'}
      <FilePicker
        label={t('Архив первой версии')}
        archive
        bind:file
        disabled={busy}
        required
      />
    {/if}
    {#if busy || stage}<div class="progress">
        <div>{stage}</div>
        <progress max="100" value={progress}></progress>
      </div>{/if}
    {#if message}<p role="alert" class="notice error">{message}</p>{/if}
    <div class="submit-row">
      <small>
        {#if data.kind !== 'game'}<Icon name="lock" size={15} />{/if}
        {data.kind === 'mod'
          ? t('До публикации мод останется приватным.')
          : data.kind === 'modpack'
            ? t('Добавьте моды в редакторе до публикации.')
            : t('Обложку и жанры можно добавить в редакторе.')}
      </small>
      <div class="buttons">
        <a href="/">{t('Отмена')}</a>
        <button type="submit" class="primary" disabled={busy}>
          {#if data.kind === 'mod'}<Icon name="upload" size={16} />{/if}
          {busy
            ? t('Выполняется…')
            : createdId
              ? t('Повторить загрузку')
              : data.kind === 'mod'
                ? t('Загрузить мод')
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
    display: inline-flex;
    gap: 7px;
    align-items: center;
    margin-bottom: 16px;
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
  .progress {
    display: grid;
    gap: 4px;
  }
  .progress progress {
    width: 100%;
    accent-color: var(--success);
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
    display: grid;
    place-items: center;
    border: 1px solid var(--line);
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
    form { gap: 13px; }
    .back { margin-bottom: 10px; }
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
</style>
