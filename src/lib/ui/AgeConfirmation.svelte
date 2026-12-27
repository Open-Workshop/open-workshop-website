<script lang="ts">
  import { confirmAge } from '#lib/age.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import ModalDialog from './ModalDialog.svelte';
  import Icon from './Icon.svelte';
  import AdultBadge from './AdultBadge.svelte';
  const { t } = useLanguage();
  let {
    onConfirm,
    onCancel,
    leavePage = false,
  }: {
    onConfirm: () => void | Promise<void>;
    onCancel: () => void;
    leavePage?: boolean;
  } = $props();
  let busy = $state(false);
  let failed = $state(false);
  async function accept() {
    if (busy) return;
    if (!confirmAge()) {
      failed = true;
      return;
    }
    busy = true;
    try {
      await onConfirm();
    } finally {
      busy = false;
    }
  }
</script>

<ModalDialog
  class="age-confirmation"
  aria-labelledby="age-title"
  aria-describedby="age-detail"
  {busy}
  onDismiss={onCancel}
>
  <header>
    <h2 id="age-title"><AdultBadge adult />{t('Вам уже есть 18 лет?')}</h2>
    <button
      class="icon-button"
      disabled={busy}
      type="button"
      aria-label={t('Закрыть')}
      onclick={onCancel}
    >
      <Icon name="close" size={18} />
    </button>
  </header>
  <p id="age-detail">
    {t('Здесь могут быть материалы для взрослых. Мы запомним ваш выбор в этом браузере на год.')}
  </p>
  {#if failed}<p class="error-text" role="alert">
      {t('Чтобы запомнить подтверждение, разрешите файлы cookie для этого сайта.')}
    </p>{/if}
  <footer>
    <button type="button" disabled={busy} onclick={onCancel}>
      {leavePage ? t('В каталог') : t('Отмена')}
    </button>
    <button type="button" class="primary" disabled={busy} onclick={accept}>
      {busy ? t('Загрузка…') : t('Мне есть 18 лет')}
    </button>
  </footer>
</ModalDialog>

<style>
  :global(dialog.age-confirmation) {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    width: min(390px, calc(100% - 24px));
    padding: 16px;
    overscroll-behavior: contain;
  }
  header,
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    justify-content: space-between;
  }
  header button {
    padding: 7px;
    flex: none;
  }
  h2 {
    margin: 0;
    display: flex;
    align-items: center;
    text-wrap: balance;
    font-size: 19px;
    line-height: 1.25;
  }
  h2 :global(.adult-badge) {
    margin-inline-end: 9px;
  }
  p {
    color: var(--secondary);
    margin: 12px 0 20px;
    font-size: 14px;
  }
  footer {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  @media (max-width: 430px) {
    h2 {
      font-size: 17px;
    }
    footer {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }
    footer .primary {
      grid-row: 1;
    }
  }
</style>
