<script lang="ts" generics="Item extends M['GenreRead']">
  import type { Snippet } from 'svelte';
  import type { M } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languageName, languages, type Language } from '#lib/i18n/locale.ts';
  import { explicitName, originalName } from '#lib/tag-groups.ts';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';

  let {
    label,
    items,
    onEdit,
    actions,
    selectable = false,
    selected = $bindable([]),
  }: {
    label: string;
    items: Item[];
    onEdit?: (item: Item, language?: Language) => void;
    actions?: Snippet<[Item]>;
    selectable?: boolean;
    selected?: number[];
  } = $props();
  const { t } = useLanguage();
  const controls = $derived(selectable || Boolean(onEdit));
</script>

{#snippet sharedName(item: Item)}
  <bdi>{originalName(item)}</bdi>
  <small><Icon name="globe" size={14} />{t('Общее для всех языков')}</small>
{/snippet}

{#snippet localizedValue(
  code: Language,
  value: string | undefined,
  editable: boolean,
  original: boolean,
)}
  <span class="compact"><LanguageFlag {code} width={18} /></span>
  {#if value}<bdi>{value}</bdi>{:else if editable}<Icon name="plus" size={16} />{:else}—{/if}
  {#if original}<small class="original">{t('Оригинал')}</small>{/if}
{/snippet}

<div class="table-container">
  <div class="matrix" class:controls class:with-actions={actions} role="table" aria-label={label}>
    <div class="line heading" role="row">
      {#if controls}<span role="columnheader">{label}</span>{/if}
      {#each languages as code}<span role="columnheader">
          <LanguageFlag {code} />{languageName[code]}
        </span>{/each}
      {#if actions}<span role="columnheader">{t('Действия')}</span>{/if}
    </div>
    {#each items as item (item.id)}
      <div class="line" class:chosen={selectable && selected.includes(item.id)} role="row">
        {#if controls}<div class="identity" role="cell">
            {#if selectable}
              <input
                type="checkbox"
                aria-label={t('Выбрать ') + originalName(item)}
                bind:group={selected}
                value={item.id}
              />
            {/if}
            {#if onEdit}
              <button
                type="button"
                class="edit"
                onclick={() => onEdit?.(item)}
                aria-label={t('Изменить') + ' ' + originalName(item)}
              >
                <Icon name="edit" size={16} />
              </button>
            {/if}
          </div>{/if}
        {#if item.language === 'all'}
          <div class="common" role="cell" aria-colspan={3}>
            {#if onEdit}
              <button type="button" class="cell" onclick={() => onEdit?.(item)}>
                {@render sharedName(item)}
              </button>
            {:else}<span class="cell">{@render sharedName(item)}</span>{/if}
          </div>
        {:else}
          {#each languages as code}
            {@const value = explicitName(item, code)}
            {@const original = item.language === code}
            <div class="translation" role="cell">
              {#if onEdit}
                <button
                  type="button"
                  class="cell"
                  class:empty={!value}
                  onclick={() => onEdit?.(item, code)}
                  aria-label={languageName[code] +
                    ' · ' +
                    (value || t('Добавить перевод') + ' · ' + originalName(item)) +
                    (original ? ' · ' + t('Оригинал') : '')}
                >
                  {@render localizedValue(code, value, true, original)}
                </button>
              {:else}<span class="cell">
                  {@render localizedValue(code, value, false, original)}
                </span>{/if}
            </div>
          {/each}
        {/if}
        {#if actions}<div class="row-actions" role="cell">{@render actions(item)}</div>{/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .table-container {
    container-type: inline-size;
  }
  .identity,
  .heading span,
  .common small {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  small {
    color: var(--muted);
    font-weight: 400;
  }
  .matrix {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 5px;
  }
  .line {
    display: grid;
    grid-template-columns: var(--controls,) repeat(3, minmax(0, 1fr)) var(--actions,);
    align-items: stretch;
    border-top: 1px solid var(--line);
    padding: 4px;
  }
  .line.heading {
    border: 0;
    background: var(--card);
    color: var(--muted);
    font-size: 14px;
  }
  .line.chosen {
    background: color-mix(in srgb, var(--link) 8%, var(--surface));
  }
  .heading span,
  .identity {
    padding: 6px 10px;
  }
  .identity {
    padding: 0 4px 0 10px;
    gap: 4px;
  }
  .matrix button {
    border: 0;
    text-align: left;
    justify-content: start;
    padding: 9px 10px;
    background: transparent;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .matrix button:hover {
    background: var(--control);
    color: var(--link-hover);
  }
  .matrix button.empty,
  .matrix .edit {
    color: var(--link);
  }
  .matrix .edit {
    padding: 8px;
  }
  .matrix.controls {
    --controls: 80px;
  }
  .matrix.with-actions {
    --actions: 108px;
  }
  .row-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-inline: 5px;
  }
  .translation,
  .common {
    display: flex;
    min-width: 0;
  }
  .cell {
    display: flex;
    align-items: center;
    width: 100%;
    overflow-wrap: anywhere;
    min-width: 0;
    padding: 9px 10px;
  }
  .cell bdi {
    min-width: 0;
  }
  .cell:has(.original) {
    flex-wrap: wrap;
    column-gap: 8px;
    row-gap: 4px;
  }
  .original {
    border: 1px solid color-mix(in srgb, var(--link) 34%, var(--border));
    border-radius: 4px;
    background: color-mix(in srgb, var(--link) 9%, transparent);
    color: var(--link);
    padding: 1px 5px;
    white-space: nowrap;
  }
  .common .cell {
    flex-wrap: wrap;
    gap: 12px;
  }
  .common {
    grid-column: span 3;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .compact {
    display: none;
  }

  @container (max-width: 620px) {
    .line {
      grid-template-columns: minmax(0, 1fr);
      padding: 6px;
    }
    .line.heading {
      display: none;
    }
    .line:nth-child(2) {
      border-top: 0;
    }
    .matrix.with-actions .line {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .identity {
      padding-inline: 8px;
    }
    .row-actions {
      grid-area: 1 / 2;
    }
    .translation,
    .common {
      grid-column: 1 / -1;
    }
    .compact {
      display: flex;
    }
    .cell {
      gap: 12px;
    }
  }
</style>
