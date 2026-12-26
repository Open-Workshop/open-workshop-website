<script lang="ts">
  import { tick } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { checked, managerClient } from '#lib/api/browser.ts';
  import type { M } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languageName, languages, type Language } from '#lib/i18n/locale.ts';
  import { explicitName, localizedName, originalName } from '#lib/tag-groups.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import LanguageFlag from '#lib/ui/LanguageFlag.svelte';

  type Genre = M['GenreRead'];
  type Source = Language | 'all';
  const { t, current } = useLanguage();
  let { data } = $props();
  let client = $derived(managerClient(data.config));
  let editing = $state<Genre | null | undefined>();
  let source = $state<Source>('all');
  let names = $state<Record<Source, string>>({ all: '', ru: '', en: '', zh: '' });
  let formElement = $state<HTMLFormElement>();
  let busy = $state(false);
  let failure = $state('');
  let listFailure = $state('');
  let genres = $derived(
    [...data.genres].sort((a, b) =>
      localizedName(a, current()).localeCompare(localizedName(b, current()), current()),
    ),
  );

  async function edit(genre: Genre | null) {
    editing = genre;
    source = genre?.language ?? current();
    names = {
      all: genre?.language === 'all' ? originalName(genre) : '',
      ru: genre && genre.language !== 'all' ? (explicitName(genre, 'ru') ?? '') : '',
      en: genre && genre.language !== 'all' ? (explicitName(genre, 'en') ?? '') : '',
      zh: genre && genre.language !== 'all' ? (explicitName(genre, 'zh') ?? '') : '',
    };
    failure = '';
    listFailure = '';
    await tick();
    formElement?.querySelector<HTMLInputElement>('input[required]')?.focus();
  }

  function changeSource(next: Source) {
    if (!names[next] && (next === 'all' || source === 'all')) names[next] = names[source];
    source = next;
  }

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !names[source].trim() || editing === undefined) return;
    busy = true;
    failure = '';
    const translations: Record<string, string | null> = {};
    if (source !== 'all')
      for (const code of languages)
        if (code !== source) translations[code] = names[code].trim() || null;
    const body = { name: names[source].trim(), language: source, translations };
    try {
      if (editing)
        checked(
          await client.PATCH('/genres/{genre_id}', {
            params: { path: { genre_id: editing.id } },
            body,
          }),
        );
      else checked(await client.POST('/genres', { body }));
      editing = undefined;
      await invalidateAll();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t('Не удалось сохранить');
      if (editing === undefined) listFailure = message;
      else failure = message;
    } finally {
      busy = false;
    }
  }

  async function remove(genre: Genre) {
    if (
      busy ||
      !confirm(
        t('Удалить жанр «{0}»? Он будет удалён из всех игр.', localizedName(genre, current())),
      )
    )
      return;
    busy = true;
    listFailure = '';
    try {
      checked(
        await client.DELETE('/genres/{genre_id}', { params: { path: { genre_id: genre.id } } }),
      );
      if (editing?.id === genre.id) editing = undefined;
      await invalidateAll();
    } catch (cause) {
      listFailure = cause instanceof Error ? cause.message : t('Ошибка');
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>{t('Управление жанрами')} · Open Workshop</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="genre-admin stack">
  <header>
    <h1>{t('Управление жанрами')}</h1>
    {#if data.genreRights.add && editing === undefined}
      <button type="button" class="primary" onclick={() => edit(null)} disabled={busy}>
        <Icon name="plus" />{t('Добавить жанр')}
      </button>
    {/if}
  </header>

  {#if editing !== undefined}
    <form class="panel stack" bind:this={formElement} onsubmit={save}>
      <h2>{editing ? t('Редактировать жанр') : t('Добавить жанр')}</h2>
      <label class="form-field">
        {t('Язык оригинала')}
        <select
          value={source}
          disabled={busy}
          onchange={(e) => changeSource(e.currentTarget.value as Source)}
        >
          {#each languages as code}<option value={code}>{languageName[code]}</option>{/each}
          <option value="all">{t('Общее для всех языков')}</option>
        </select>
      </label>
      {#each source === 'all' ? ['all' as const] : languages as code}
        <label class="form-field">
          {#if code === 'all'}{t('Название')}{:else}
            <span class="language"><LanguageFlag {code} />{languageName[code]}</span>
          {/if}
          <input
            required={code === source}
            maxlength="128"
            bind:value={names[code]}
            disabled={busy}
            placeholder={code === source ? '' : t('Добавить перевод')}
          />
        </label>
      {/each}
      {#if source === 'all' && editing?.language !== 'all' && Object.values(editing?.translations ?? {}).length}
        <small>{t('При сохранении переводы будут удалены.')}</small>
      {/if}
      {#if failure}<p class="error-text" role="alert">{failure}</p>{/if}
      <div class="actions">
        <button type="button" onclick={() => (editing = undefined)} disabled={busy}>
          {t('Отмена')}
        </button>
        <button type="submit" class="primary" disabled={busy || !names[source].trim()}>
          {t('Сохранить')}
        </button>
      </div>
    </form>
  {/if}

  {#if listFailure}<p class="error-text" role="alert">{listFailure}</p>{/if}
  {#if genres.length}
    <ul class="panel">
      {#each genres as genre (genre.id)}
        <li>
          <div class="labels">
            <strong>{localizedName(genre, current())}</strong>
            <div class="names">
              {#if genre.language === 'all'}
                <small class="muted">{t('Общее для всех языков')}</small>
              {:else}
                {#each languages as code}
                  {@const name = explicitName(genre, code)}
                  {#if name}<small class="language" title={languageName[code]}>
                      <LanguageFlag {code} />{name}
                    </small>{/if}
                {/each}
              {/if}
            </div>
          </div>
          <div class="actions">
            {#if data.genreRights.edit}
              <button
                type="button"
                onclick={() => edit(genre)}
                disabled={busy || editing !== undefined}
              >
                <Icon name="edit" />{t('Редактировать')}
              </button>
            {/if}
            {#if data.genreRights.delete}
              <button
                type="button"
                class="error-text"
                onclick={() => remove(genre)}
                disabled={busy}
              >
                {t('Удалить')}
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">{t('Пока ничего нет')}</p>
  {/if}
</main>

<style>
  .genre-admin {
    width: min(940px, calc(100% - 32px));
    margin: 32px auto;
  }
  header,
  li,
  .actions,
  .names,
  .language {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header,
  li {
    justify-content: space-between;
  }
  h1,
  h2 {
    margin: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding-block: 0;
  }
  li {
    padding-block: 14px;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .labels {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .names {
    flex-wrap: wrap;
    margin-top: 5px;
  }
  .language {
    gap: 6px;
  }
  .actions {
    justify-content: end;
    flex-wrap: wrap;
  }
  header {
    flex-wrap: wrap;
  }
  @media (max-width: 580px) {
    li {
      align-items: start;
      flex-direction: column;
    }
  }
</style>
