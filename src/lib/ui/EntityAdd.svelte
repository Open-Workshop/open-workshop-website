<script lang="ts">
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import RichEditor from '#lib/ui/RichEditor.svelte';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { goto, beforeNavigate } from '$app/navigation';
  import type { PageData } from '../../routes/[kind=entity]/add/$types';
  let { data }: { data: PageData } = $props();
  let name = $state('');
  let description = $state('');
  let game = $state<{ id: number; name: string } | null>(null);
  let type = $state<'game' | 'app'>('game');
  let adult = $state(false);
  let file = $state<File | null>(null);
  let progress = $state(0);
  let stage = $state('');
  let message = $state('');
  let busy = $state(false);
  let createdId = $state<number | null>(null);
  let completed = false;
  beforeNavigate((navigation) => {
    if (completed || !(name || description || game || file || adult || type !== 'game' || busy))
      return;
    if (
      navigation.type === 'leave' ||
      !confirm('Введённые данные ещё не сохранены. Покинуть страницу?')
    )
      navigation.cancel();
  });
  let label = $derived(
    data.kind === 'game'
      ? 'Создание игры'
      : data.kind === 'modpack'
        ? 'Создание модпака'
        : 'Загрузка мода',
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
      message = 'Заполните обязательные поля';
      return;
    }
    busy = true;
    message = '';
    stage = 'Создание записи';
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
        if (!entity) throw new Error('Не получен ID созданной записи');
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
      message = cause instanceof Error ? cause.message : 'Ошибка создания';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>{label} · Open Workshop</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width add-page">
  <div class="breadcrumbs"><a href="/">Каталог</a><span>›</span>{label}</div>
  <form class="panel stack" onsubmit={submit}>
    <h1>{label}</h1>
    <label class="form-field">
      <span>Название</span><input
        bind:value={name}
        maxlength="128"
        required
        disabled={busy || createdId !== null}
      />
    </label>
    {#if data.kind === 'game'}<label class="form-field">
        <span>Тип</span><select bind:value={type} disabled={busy}>
          <option value="game">Игра</option><option value="app">Приложение</option>
        </select>
      </label>{:else}
      <div class="form-field">
        <span class="field-label">Игра</span>{#if game}<div class="chosen">
            <strong>{game.name}</strong><button
              type="button"
              disabled={busy || createdId !== null}
              onclick={() => (game = null)}
            >
              ×
            </button>
          </div>{:else}<EntityPicker
            config={data.config}
            kind="game"
            placeholder="Выбрать игру"
            disabled={busy}
            onselect={(v) => (game = v)}
          />{/if}
      </div>
      <label class="check">
        <input type="checkbox" bind:checked={adult} disabled={busy} />Контент 18+
      </label>
    {/if}
    <RichEditor bind:value={description} label="Краткое описание" limit={256} disabled={busy} />
    {#if data.kind === 'mod'}<label class="file-area">
        <span>Первая версия мода</span><input
          type="file"
          accept=".zip,application/zip"
          disabled={busy}
          onchange={(e) => (file = e.currentTarget.files?.[0] ?? null)}
        />
      </label>{/if}
    {#if busy || stage}<div class="progress">
        <div>{stage}</div>
        <progress max="100" value={progress}></progress>
      </div>{/if}
    {#if message}<p role="alert" class="notice error">{message}</p>{/if}
    <div class="buttons">
      <a href="/">Отмена</a><button type="submit" class="primary" disabled={busy}>
        {busy
          ? 'Выполняется…'
          : createdId
            ? 'Повторить загрузку'
            : data.kind === 'mod'
              ? 'Загрузить мод'
              : 'Создать'}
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
  .file-area {
    border: 1px dashed var(--muted);
    padding: 18px;
    text-align: center;
    border-radius: 4px;
    display: grid;
    gap: 10px;
  }
  .file-area input {
    width: 100%;
    min-width: 0;
    max-width: 100%;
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
    .file-area {
      grid-template-columns: minmax(0, 1fr);
      min-width: 0;
      padding: 10px;
    }
    .buttons {
      flex-wrap: wrap;
    }
  }
</style>
