<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Dialog from './Dialog.svelte';
  import type { Row } from './editor.svelte.ts';

  let {
    row,
    busy,
    canDelete,
    last,
  }: {
    row: Row;
    busy: boolean;
    canDelete: boolean;
    last: boolean;
  } = $props();
  const { t } = useLanguage();
  let confirmDelete = $state(false);
  const withdrawn = $derived(row.original?.status === 'withdrawn');
  const pending = $derived(
    row.action === 'delete' || row.action === 'withdraw' || (withdrawn && row.action === 'publish'),
  );
  const published = $derived(row.original?.status === 'published');
  const canRemove = $derived(canDelete && (!published || !last));
</script>

{#if pending || withdrawn || (published && !last) || canRemove}
  <div class="actions">
    {#if pending}
      <button
        type="button"
        disabled={busy}
        onclick={() => {
          row.action = row.action === 'delete' && row.publishOnUndo ? 'publish' : undefined;
          row.publishOnUndo = undefined;
        }}
      >
        <Icon name="undo" />{row.action === 'delete'
          ? t('Отменить удаление')
          : row.action === 'withdraw'
            ? t('Отменить снятие')
            : t('Отменить публикацию')}
      </button>
    {:else}
      {#if withdrawn}
        <button type="button" disabled={busy} onclick={() => (row.action = 'publish')}>
          <Icon name="check" />{t('Опубликовать повторно')}
        </button>
      {:else if published}
        <button type="button" disabled={busy} onclick={() => (row.action = 'withdraw')}>
          <Icon name="eye-off" />{t('Снять с публикации')}
        </button>
      {/if}
      {#if canRemove}
        <button type="button" class="danger" disabled={busy} onclick={() => (confirmDelete = true)}>
          <Icon name="trash" />{t('Удалить билд')}
        </button>
      {/if}
    {/if}
  </div>
{/if}

{#if confirmDelete && canRemove}
  {@const close = () => (confirmDelete = false)}
  <Dialog title={t('Удалить билд?')} {close}>
    {#snippet subtitle()}{row.original?.filename}{/snippet}
    <p>
      {t(
        'После сохранения архив, теги и связи билда будут удалены без возможности восстановления.',
      )}
    </p>
    {#snippet actions()}
      <button type="button" onclick={close}>{t('Отмена')}</button>
      <button
        type="button"
        class="danger"
        disabled={busy}
        onclick={() => {
          row.publishOnUndo = row.action === 'publish';
          row.action = 'delete';
          close();
        }}
      >
        <Icon name="trash" />{t('Удалить билд')}
      </button>
    {/snippet}
  </Dialog>
{/if}

<style>
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 18px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  .danger {
    color: var(--danger);
  }
  p {
    margin: 0;
  }
  @media (max-width: 520px) {
    .actions button {
      width: 100%;
    }
  }
</style>
