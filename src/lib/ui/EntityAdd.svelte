<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import RichEditor from '#lib/ui/RichEditor.svelte';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { goto, beforeNavigate } from '$app/navigation';
  import { untrack } from 'svelte';
  import type { PageData } from '../../routes/[kind=entity]/add/$types';
  const { t } = useLanguage();
  let { data }: { data: PageData } = $props();
  let name = $state('');
  let description = $state('');
  let game = $state<{ id: number; name: string } | null>(untrack(() => data.initialGame));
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
  beforeNavigate((navigation) => {
    if (
      completed ||
      !(
        name ||
        description ||
        game?.id !== data.initialGame?.id ||
        file ||
        adult ||
        type !== 'game' ||
        busy
      )
    )
      return;
    if (
      navigation.type === 'leave' ||
      !confirm(t('Введённые данные ещё не сохранены. Покинуть страницу?'))
    )
      navigation.cancel();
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
      (data.kind === 'mod' && (!game || !file))
    ) {
      message = !name.trim()
        ? t('Введите название.')
        : !description.trim()
          ? t('Добавьте краткое описание.')
          : description.length > 256
            ? t('Краткое описание слишком длинное.')
            : !game
              ? t('Выберите игру.')
              : t('Выберите ZIP-архив.');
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
                      game_id: game?.id,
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
            format: 'zip',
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
  <div class="breadcrumbs"><a href="/">{t('Каталог')}</a><span>›</span>{label}</div>
  <form class="panel stack" onsubmit={submit}>
    <h1>{label}</h1>
    {#if data.kind !== 'game'}<p class="muted">
        {t('Новая запись приватная. Опубликовать её можно после заполнения редактора.')}
      </p>{/if}
    <label class="form-field">
      <span>{t('Название *')}</span><input
        bind:value={name}
        maxlength="128"
        required
        disabled={fieldsLocked}
      />
    </label>
    {#if data.kind === 'game'}<label class="form-field">
        <span>{t('Тип')}</span><select bind:value={type} disabled={fieldsLocked}>
          <option value="game">{t('Игра')}</option><option value="app">{t('Приложение')}</option>
        </select>
      </label>{:else}
      <div class="form-field">
        <span class="field-label">
          {t('Игра')}
          {data.kind === 'mod' ? '*' : t('(необязательно)')}
        </span>{#if game}<div class="chosen">
            <strong>{game.name}</strong><button
              type="button"
              disabled={fieldsLocked}
              onclick={() => (game = null)}
            >
              ×
            </button>
          </div>{:else}<EntityPicker
            config={data.config}
            kind="game"
            placeholder={t('Выбрать игру')}
            disabled={fieldsLocked}
            onselect={(v) => (game = v)}
          />{/if}
      </div>
      <label class="check">
        <input type="checkbox" bind:checked={adult} disabled={fieldsLocked} />{t('Контент 18+')}
      </label>
    {/if}
    <RichEditor
      bind:value={description}
      label={t('Краткое описание')}
      limit={256}
      required
      disabled={fieldsLocked}
    />
    {#if data.kind === 'mod'}<FilePicker
        label={t('Архив ZIP')}
        accept=".zip,application/zip"
        bind:file
        disabled={busy}
        required
      />{/if}
    {#if busy || stage}<div class="progress">
        <div>{stage}</div>
        <progress max="100" value={progress}></progress>
      </div>{/if}
    {#if message}<p role="alert" class="notice error">{message}</p>{/if}
    <div class="buttons">
      <a href="/">{t('Отмена')}</a><button type="submit" class="primary" disabled={busy}>
        {busy
          ? t('Выполняется…')
          : createdId
            ? t('Повторить загрузку')
            : data.kind === 'mod'
              ? t('Загрузить мод')
              : t('Создать')}
      </button>
    </div>
  </form>
</main>

<style>
  .add-page {
    max-width: 680px;
  }
  .add-page form {
    padding: 24px;
    gap: 17px;
  }
  .buttons,
  .chosen {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .chosen {
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .progress {
    display: grid;
    gap: 4px;
  }
  .progress progress {
    width: 100%;
    accent-color: var(--success);
  }
  @media (max-width: 744px) {
    .add-page form {
      padding: 14px;
      min-width: 0;
    }
    .buttons {
      flex-wrap: wrap;
    }
  }
</style>
