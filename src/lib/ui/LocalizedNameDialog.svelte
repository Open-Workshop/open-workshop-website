<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languageName, languages, type Language } from '#lib/i18n/locale.ts';
  import ModalDialog from './ModalDialog.svelte';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';
  import {
    changeNameSource,
    localizedNameBody,
    type LocalizedName,
    type LocalizedNameBody,
    type LocalizedNameDraft,
    type NameAlternatives,
    type SourceLanguage,
  } from './localized-name-draft.ts';

  let {
    draft = $bindable(),
    title,
    item,
    id,
    focusLanguage,
    busy = false,
    merge = false,
    alternatives,
    hasTranslations = Boolean(Object.keys(item?.translations ?? {}).length),
    submitLabel,
    sharedNameLabel,
    message = '',
    introduction,
    fields,
    errorAction,
    onSourceChange,
    onClose,
    onSave,
    onDelete,
  }: {
    draft: LocalizedNameDraft;
    title: string;
    item?: LocalizedName;
    id?: number;
    focusLanguage?: Language;
    busy?: boolean;
    merge?: boolean;
    alternatives?: NameAlternatives;
    hasTranslations?: boolean;
    submitLabel: string;
    sharedNameLabel: string;
    message?: string;
    introduction?: Snippet;
    fields?: Snippet;
    errorAction?: Snippet;
    onSourceChange?: () => void;
    onClose: () => void;
    onSave: (body: LocalizedNameBody) => void | Promise<void>;
    onDelete?: () => void | Promise<void>;
  } = $props();

  const { t } = useLanguage();
  let dialog = $state<HTMLDialogElement>();

  function focusInput() {
    const code = draft.source === 'all' ? 'all' : (focusLanguage ?? draft.source);
    dialog?.querySelector<HTMLInputElement>('[data-lang="' + code + '"]')?.focus();
  }

  function close() {
    dialog?.close();
    onClose();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const body = localizedNameBody(draft, item, merge);
    if (body.name) void onSave(body);
  }
</script>

<ModalDialog
  class="localized-name-dialog"
  bind:element={dialog}
  aria-label={title}
  {busy}
  onDismiss={close}
  onShow={focusInput}
>
  <form class="stack" onsubmit={submit}>
    <header>
      <h2>
        {title}{#if id}<small>#{id}</small>{/if}
      </h2>
      <button type="button" aria-label={t('Закрыть')} disabled={busy} onclick={close}>
        <Icon name="close" />
      </button>
    </header>
    {@render introduction?.()}
    <fieldset class="stack" disabled={busy}>
      <div class="selectors">
        <label class="form-field">
          {t('Язык оригинала')}
          <select
            value={draft.source}
            onchange={(e) => {
              changeNameSource(draft, e.currentTarget.value as SourceLanguage);
              onSourceChange?.();
            }}
          >
            {#each languages as code}<option value={code}>{languageName[code]}</option>{/each}
            <option value="all">{t('Общее для всех языков')}</option>
          </select>
        </label>
        {@render fields?.()}
      </div>
      {#if draft.source === 'all'}
        <label class="form-field">
          {sharedNameLabel}
          <input required data-lang="all" maxlength="128" bind:value={draft.values.all} />
        </label>
        {#if hasTranslations}<p class="notice error">
            {t('При сохранении переводы будут удалены.')}
          </p>{/if}
      {:else}
        {#each languages as code}
          <label class="lang-field">
            <span>
              <LanguageFlag {code} />{languageName[code]}{draft.source === code ? ' *' : ''}
            </span>
            <input
              data-lang={code}
              required={code === draft.source}
              aria-label={languageName[code]}
              bind:value={draft.values[code]}
              maxlength="128"
              placeholder={draft.source === code ? '' : t('Добавить перевод')}
            />
          </label>
          {#if (alternatives?.[code].length ?? 0) > 1}
            <div class="alternatives">
              {#each alternatives?.[code] ?? [] as value}
                <button type="button" onclick={() => (draft.values[code] = value)}>{value}</button>
              {/each}
            </div>
          {/if}
        {/each}
      {/if}
      {#if message}
        <div class="notice error" role="alert">
          {message}
          {@render errorAction?.()}
        </div>
      {/if}
      <footer>
        {#if onDelete}<button type="button" class="danger" onclick={onDelete}>
            <Icon name="trash" size={16} />{t('Удалить')}
          </button>{/if}
        <button type="button" onclick={close}>{t('Отмена')}</button>
        <button class="primary" type="submit" disabled={!draft.values[draft.source].trim() || busy}>
          {submitLabel}
        </button>
      </footer>
    </fieldset>
  </form>
</ModalDialog>

<style>
  :global(.localized-name-dialog) {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    width: min(535px, 95vw);
    max-height: 92dvh;
    padding: 20px;
    overscroll-behavior: contain;
  }
  h2 {
    margin: 0;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  header,
  footer,
  .alternatives,
  .lang-field span {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    justify-content: space-between;
  }
  header small {
    margin-inline-start: 8px;
    color: var(--muted);
    font-weight: 400;
  }
  header button {
    padding: 7px;
  }
  .selectors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
    gap: 10px;
  }
  .form-field,
  select,
  input {
    min-width: 0;
  }
  .lang-field {
    display: grid;
    grid-template-columns: 120px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }
  footer,
  .alternatives {
    flex-wrap: wrap;
  }
  footer {
    justify-content: flex-end;
    padding-top: 6px;
  }
  footer .danger {
    margin-inline-end: auto;
  }
  @media (max-width: 490px) {
    :global(.localized-name-dialog) {
      padding: 14px;
    }
    .lang-field {
      grid-template-columns: 1fr;
    }
    footer button {
      padding-inline: 7px;
    }
  }
</style>
