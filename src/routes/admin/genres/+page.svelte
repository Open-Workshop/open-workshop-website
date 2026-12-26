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
  import LocalizedNamesTable from '#lib/ui/LocalizedNamesTable.svelte';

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

  async function edit(genre: Genre | null, language?: Language) {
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
    const focus = source === 'all' ? source : (language ?? source);
    formElement?.querySelector<HTMLInputElement>('[data-lang="' + focus + '"]')?.focus();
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
            data-lang={code}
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
    <fieldset class="genres-table" disabled={busy || editing !== undefined}>
      <LocalizedNamesTable
        label={t('Жанр')}
        items={genres}
        onEdit={data.genreRights.edit ? edit : undefined}
        actions={data.genreRights.delete ? deleteAction : undefined}
      />
    </fieldset>
  {:else}
    <p class="muted">{t('Пока ничего нет')}</p>
  {/if}
</main>

{#snippet deleteAction(genre: Genre)}
  <button
    type="button"
    class="error-text"
    aria-label={t('Удалить жанр') + ' · ' + localizedName(genre, current())}
    onclick={() => remove(genre)}
  >
    <Icon name="trash" size={16} />
  </button>
{/snippet}

<style>
  .genre-admin {
    width: min(940px, calc(100% - 32px));
    margin: 32px auto;
  }
  .genres-table {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  header,
  .actions,
  .language {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  h1,
  h2 {
    margin: 0;
  }
  .language {
    gap: 6px;
  }
  .actions {
    justify-content: end;
    flex-wrap: wrap;
  }
</style>
