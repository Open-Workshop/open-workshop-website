<script lang="ts">
  import ModalDialog from '#lib/ui/ModalDialog.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { bytes } from './graph.ts';
  import type { PackDraft } from './draft.svelte.ts';
  import SeparateRequirements from './SeparateRequirements.svelte';
  import PackItem from './PackItem.svelte';

  let { draft }: { draft: PackDraft } = $props();
  const { t, formatSize } = useLanguage();
  let picked = $state<number | null>(null);
  let keep = $derived(draft.conflict.find((m) => m.id === picked) ?? draft.conflict[1]);
  let drop = $derived(draft.conflict.find((m) => m !== keep));
  let heading = $derived(draft.conflict.length ? t('Конфликт модов') : t('Добавление модов'));
  function cancel() {
    picked = null;
    draft.review = null;
  }
</script>

{#if draft.review}
  <ModalDialog class="modal" aria-label={heading} busy={draft.pending} onDismiss={cancel}>
    <div class="panel stack">
      <header>
        {#if draft.conflict.length}<Icon name="conflict" />{/if}
        <h2>{heading}</h2>
        <button aria-label={t('Закрыть')} onclick={cancel} disabled={draft.pending}>
          <Icon name="close" />
        </button>
      </header>
      {#if draft.conflict.length && drop}
        <p>{t('Эти моды несовместимы. Какой из них оставить в сборке?')}</p>
        {#each draft.conflict as item (item.id)}
          <label class:chosen={keep.id === item.id}>
            <input
              type="radio"
              name="keep-mod"
              checked={keep.id === item.id}
              onchange={() => (picked = item.id)}
            />
            <PackItem
              {item}
              detail={(draft.byId.has(item.id) ? t('Уже в составе') : t('Добавляете сейчас')) +
                ' · ' +
                formatSize(item.sizeDirect)}
            />
          </label>
        {/each}
        {#if draft.byId.has(drop.id) && !draft.byId.has(keep.id)}<small>
            {t('Замена сохранит позицию мода в списке.')}
          </small>{/if}
      {:else}
        {@const additions = draft.review.items.filter((m) => !draft.byId.has(m.id))}
        {#each [false, true] as auto}
          {@const rows = additions.filter((m) => m.auto_added === auto)}
          {#if rows.length}
            <strong>{auto ? t('Добавятся автоматически') : t('Выбрано:')} {rows.length}</strong>
            {#each rows as item (item.id)}<PackItem
                {item}
                detail={formatSize(item.sizeDirect)}
              />{/each}
          {/if}
        {/each}
        <SeparateRequirements mods={draft.review.installSeparately} />
        <div class="total">
          {t('Модов в сборке')}<b>{draft.items.length} → {draft.review.items.length}</b>
        </div>
        <div class="total">
          {t('Размер архивов')}<b>
            +{formatSize(bytes(additions))} · {formatSize(bytes(draft.review.items))}
          </b>
        </div>
      {/if}
      {#if draft.failed}<span class="error-text">
          {t('Не удалось проверить состав. Попробуйте ещё раз.')}
        </span>{/if}
      <footer>
        <button onclick={cancel} disabled={draft.pending}>{t('Отмена')}</button>
        {#if drop}<button
            class="primary"
            disabled={draft.pending}
            onclick={() => drop && draft.resolve(keep, drop)}
          >
            {draft.byId.has(drop.id) && !draft.byId.has(keep.id)
              ? t('Заменить мод')
              : t('Оставить выбранный')}
          </button>
        {:else}<button
            class="primary"
            disabled={draft.pending}
            onclick={() => draft.review && draft.commit(draft.review)}
          >
            <Icon name="plus" />{t('Добавить в состав')}
          </button>{/if}
      </footer>
    </div>
  </ModalDialog>
{/if}

<style>
  input[type='radio'] {
    accent-color: var(--link);
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }
  header :global(svg) {
    color: #eac085;
  }
  header button :global(svg) {
    color: var(--muted);
  }
  header,
  footer,
  .total,
  label {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  h2 {
    font-size: 20px;
    margin: 0 auto 0 0;
  }
  p {
    margin: 0;
  }
  label {
    border: 1px solid var(--border);
    padding: 12px;
    border-radius: 4px;
    cursor: pointer;
  }
  .chosen {
    border-color: var(--link);
    background: #1b2939;
  }
  small {
    color: var(--muted);
  }
  .total {
    justify-content: space-between;
  }
  footer {
    justify-content: flex-end;
    position: sticky;
    bottom: 0;
    background: var(--surface);
    padding-top: 12px;
    border-top: 1px solid var(--border);
    flex-wrap: wrap;
  }
  @media (max-width: 510px) {
    .total {
      font-size: 13px;
    }
    .total b {
      white-space: nowrap;
    }
    footer {
      gap: 6px;
    }
    footer button {
      font-size: 13px;
      padding: 7px;
    }
  }
</style>
