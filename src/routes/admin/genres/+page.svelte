<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { checked, managerClient } from '#lib/api/browser.ts';
  import type { M } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { Language } from '#lib/i18n/locale.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import LocalizedNameDialog from '#lib/ui/LocalizedNameDialog.svelte';
  import { localizedNameDraft, type LocalizedNameBody } from '#lib/ui/localized-name-draft.ts';
  import LocalizedNamesTable from '#lib/ui/LocalizedNamesTable.svelte';

  type Genre = M['GenreRead'];
  const { t, current } = useLanguage();
  let { data } = $props();
  let client = $derived(managerClient(data.config));
  let editing = $state<Genre | null | undefined>();
  let draft = $state(localizedNameDraft(undefined, 'all'));
  let focusLanguage = $state<Language>();
  let busy = $state(false);
  let failure = $state('');
  let listFailure = $state('');
  let genres = $derived(
    [...data.genres].sort((a, b) =>
      localizedName(a, current()).localeCompare(localizedName(b, current()), current()),
    ),
  );

  function edit(genre: Genre | null, language?: Language) {
    draft = localizedNameDraft(genre ?? undefined, genre?.language ?? current());
    focusLanguage = language;
    failure = '';
    listFailure = '';
    editing = genre;
  }

  async function save(body: LocalizedNameBody) {
    if (busy || editing === undefined) return;
    busy = true;
    failure = '';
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
      const message = cause instanceof Error ? cause.message : t('Ошибка');
      if (editing?.id === genre.id) failure = message;
      else listFailure = message;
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
    {#if data.genreRights.add}
      <button type="button" class="primary" onclick={() => edit(null)} disabled={busy}>
        <Icon name="plus" />{t('Добавить жанр')}
      </button>
    {/if}
  </header>

  {#if listFailure}<p class="error-text" role="alert">{listFailure}</p>{/if}
  {#if genres.length}
    <fieldset class="genres-table" disabled={busy}>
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

{#if editing !== undefined}
  <LocalizedNameDialog
    bind:draft
    title={editing ? t('Редактировать жанр') : t('Добавить жанр')}
    item={editing ?? undefined}
    id={editing?.id}
    {focusLanguage}
    {busy}
    message={failure}
    submitLabel={t('Сохранить')}
    sharedNameLabel={t('Название')}
    onClose={() => (editing = undefined)}
    onSave={save}
    onDelete={editing && data.genreRights.delete
      ? () => {
          if (editing) return remove(editing);
        }
      : undefined}
  />
{/if}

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
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  h1 {
    margin: 0;
  }
</style>
